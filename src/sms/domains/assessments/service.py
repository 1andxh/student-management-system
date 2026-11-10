from decimal import Decimal
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from sms.domains.audit.service import AuditService
from sms.domains.assessments.exceptions import (
    AssessmentMaxBelowScoresError,
    AssessmentHasGradesError,
    AssessmentNotFoundError,
    GradeAlreadyExistsError,
    GradeNotFoundError,
    ScoreExceedsMaxScoreError,
    StudentNotEnrolledError,
)
from sms.domains.assessments.models import Assessment, Grade
from sms.domains.assessments.repository import AssessmentRepository, GradeRepository
from sms.domains.assessments.schemas import (
    AssessmentCreate,
    AssessmentUpdate,
    ClassGradebookRead,
    GradebookAssessmentColumn,
    GradebookStudentRow,
    GradeCreate,
    GradeUpdate,
)
from sms.domains.classes.exceptions import ClassNotFoundError, NotYourClassError
from sms.domains.classes.models import Class
from sms.domains.classes.repository import ClassRepository
from sms.domains.enrollments.models import EnrollmentStatus
from sms.domains.enrollments.repository import EnrollmentRepository
from sms.domains.students.exceptions import StudentNotFoundError
from sms.domains.students.repository import StudentRepository
from sms.domains.teachers.repository import TeacherRepository
from sms.domains.users.models import User, UserRole


def _constraint_name(exc: IntegrityError) -> str | None:
    """The violated constraint's name, from the driver error under
    SQLAlchemy's wrapper (the same approach as the timetable domain)."""
    orig = exc.orig
    return getattr(orig, "constraint_name", None) or getattr(getattr(orig, "__cause__", None), "constraint_name", None)


class AssessmentService:
    """A TEACHER caller is restricted to classes they teach (Class.teacher_id
    matches their own linked Teacher.id) — ADMIN/SUPER_ADMIN are
    unrestricted. 403 (NotYourClassError), not 404: unlike Grade's
    student-vs-student scoping, Class existence is already visible to any
    authenticated user via GET /classes, so there's nothing to hide. See
    docs/adr/0019."""

    def __init__(
        self,
        repository: AssessmentRepository,
        class_repository: ClassRepository,
        teacher_repository: TeacherRepository,
    ) -> None:
        self._repository = repository
        self._class_repository = class_repository
        self._teacher_repository = teacher_repository

    async def _get_my_teacher_id(self, current_user: User) -> UUID | None:
        my_teacher = await self._teacher_repository.get_by_user_id(current_user.id)
        return my_teacher.id if my_teacher is not None else None

    async def _check_owns_class(self, current_user: User, cls: Class) -> None:
        if current_user.role != UserRole.TEACHER:
            return
        my_teacher_id = await self._get_my_teacher_id(current_user)
        if my_teacher_id is None or cls.teacher_id != my_teacher_id:
            raise NotYourClassError()

    async def create(self, current_user: User, data: AssessmentCreate) -> Assessment:
        cls = await self._class_repository.get(data.class_id)
        if cls is None:
            raise ClassNotFoundError()
        await self._check_owns_class(current_user, cls)

        # No IntegrityError wrapping, deliberately — same reasoning as
        # ClassService.create() (docs/adr/0016): no uniqueness concept for
        # Assessment, and max_score is already Pydantic-validated.
        assessment = Assessment(
            class_id=data.class_id,
            name=data.name,
            type=data.type,
            max_score=data.max_score,
            date=data.date,
        )
        return await self._repository.add(assessment)

    async def get(self, current_user: User, assessment_id: UUID) -> Assessment:
        assessment = await self._repository.get(assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()
        if current_user.role == UserRole.TEACHER:
            # Fail closed, not open, if the class is unexpectedly missing —
            # ON DELETE RESTRICT makes this state impossible today, but the
            # check shouldn't silently no-op if that guarantee ever changes
            # (security-auditor finding, docs/adr/0019).
            cls = await self._class_repository.get(assessment.class_id)
            if cls is None:
                raise NotYourClassError()
            await self._check_owns_class(current_user, cls)
        return assessment

    async def list(
        self, current_user: User, *, limit: int, offset: int, class_id: UUID | None = None
    ) -> tuple[list[Assessment], int]:
        if current_user.role == UserRole.TEACHER:
            my_teacher_id = await self._get_my_teacher_id(current_user)
            if my_teacher_id is None:
                return [], 0
            owned = await self._class_repository.list_by_teacher_id(my_teacher_id)
            owned_ids = {c.id for c in owned}
            if class_id is not None:
                if class_id not in owned_ids:
                    raise NotYourClassError()
                return await self._repository.list(limit=limit, offset=offset, class_id=class_id)
            return await self._repository.list(
                limit=limit, offset=offset, class_ids=list(owned_ids)
            )
        return await self._repository.list(limit=limit, offset=offset, class_id=class_id)

    async def update(
        self, current_user: User, assessment_id: UUID, data: AssessmentUpdate
    ) -> Assessment:
        assessment = await self._repository.get(assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()

        current_class = await self._class_repository.get(assessment.class_id)
        if current_class is None:
            raise NotYourClassError()
        await self._check_owns_class(current_user, current_class)

        updates = data.model_dump(exclude_unset=True)
        if "class_id" in updates:
            new_class = await self._class_repository.get(updates["class_id"])
            if new_class is None:
                raise ClassNotFoundError()
            await self._check_owns_class(current_user, new_class)

        # Lowering the maximum below a score already given would leave that
        # score above it (averages over 100%). Refuse; the caller lowers the
        # score first (security review F5, docs/adr/0032).
        new_max = updates.get("max_score")
        if new_max is not None and new_max < assessment.max_score:
            highest = await self._repository.highest_score(assessment_id)
            if highest is not None and highest > new_max:
                raise AssessmentMaxBelowScoresError()

        for field, value in updates.items():
            setattr(assessment, field, value)
        return await self._repository.add(assessment)

    async def delete(self, current_user: User, assessment_id: UUID) -> None:
        assessment = await self._repository.get(assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()

        cls = await self._class_repository.get(assessment.class_id)
        if cls is None:
            raise NotYourClassError()
        await self._check_owns_class(current_user, cls)

        # Grades reference the assessment ON DELETE RESTRICT (academic
        # records). Report that as a 409 the caller can act on, instead of
        # letting the database refuse it as a 500. The pre-check narrows the
        # window; the constraint closes it (a grade added in between), and
        # both surface as the same error (docs/adr/0004's pattern).
        if await self._repository.has_grades(assessment_id):
            raise AssessmentHasGradesError()
        try:
            await self._repository.remove(assessment)
        except IntegrityError as exc:
            raise AssessmentHasGradesError() from exc


class GradeService:
    """Depends on AssessmentRepository (own domain), StudentRepository
    (students), EnrollmentRepository (enrollments), ClassRepository and
    TeacherRepository (for the teacher-ownership check) — the same
    one-way fan-in shape ClassService/EnrollmentService already
    established (docs/adr/0016, 0017). See docs/adr/0018 for the STUDENT
    self-view scoping reasoning (404, not 403, for a grade that isn't
    theirs) and docs/adr/0019 for the parallel TEACHER class-ownership
    scoping (403, not 404 — Class/Assessment existence isn't hidden from
    an authenticated user the way another student's grade is)."""

    def __init__(
        self,
        repository: GradeRepository,
        assessment_repository: AssessmentRepository,
        student_repository: StudentRepository,
        enrollment_repository: EnrollmentRepository,
        class_repository: ClassRepository,
        teacher_repository: TeacherRepository,
        audit_service: AuditService,
    ) -> None:
        self._repository = repository
        self._assessment_repository = assessment_repository
        self._student_repository = student_repository
        self._enrollment_repository = enrollment_repository
        self._class_repository = class_repository
        self._teacher_repository = teacher_repository
        self._audit = audit_service

    async def _get_my_student_id(self, current_user: User) -> UUID | None:
        my_student = await self._student_repository.get_by_user_id(current_user.id)
        return my_student.id if my_student is not None else None

    async def _get_my_teacher_id(self, current_user: User) -> UUID | None:
        my_teacher = await self._teacher_repository.get_by_user_id(current_user.id)
        return my_teacher.id if my_teacher is not None else None

    async def _check_owns_assessments_class(self, current_user: User, assessment: Assessment) -> None:
        if current_user.role != UserRole.TEACHER:
            return
        my_teacher_id = await self._get_my_teacher_id(current_user)
        cls = await self._class_repository.get(assessment.class_id)
        if my_teacher_id is None or cls is None or cls.teacher_id != my_teacher_id:
            raise NotYourClassError()

    async def _write_audited(
        self,
        current_user: User,
        grade: Grade,
        action: str,
        before: Decimal | None,
        *,
        delete: bool = False,
    ) -> Grade:
        """Write one grade change and its audit entry in one transaction
        (docs/adr/0011's pattern, applied to grades in docs/adr/0032): both
        are flushed, then committed together, so a change can never be
        durable without its record. Records who, and the score before and
        after; a cleared grade has no "after", a new one no "before"."""
        def snapshot(score: Decimal | None) -> dict | None:
            if score is None:
                return None
            return {
                "assessment_id": str(grade.assessment_id),
                "student_id": str(grade.student_id),
                "score": f"{Decimal(score):.2f}",
            }

        try:
            if delete:
                await self._repository.remove(grade, commit=False)
            else:
                grade = await self._repository.add(grade, commit=False)
            await self._audit.record(
                actor_user_id=current_user.id,
                action=action,
                before=snapshot(before),
                after=None if delete else snapshot(grade.score),
                commit=False,
            )
            await self._repository.commit()
        except Exception:
            await self._repository.rollback()
            raise
        return grade

    async def create(self, current_user: User, data: GradeCreate) -> Grade:
        assessment = await self._assessment_repository.get(data.assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()

        await self._check_owns_assessments_class(current_user, assessment)

        if await self._student_repository.get(data.student_id) is None:
            raise StudentNotFoundError()
        if data.score > assessment.max_score:
            raise ScoreExceedsMaxScoreError()

        enrollment = await self._enrollment_repository.get_by_student_and_class(
            data.student_id, assessment.class_id
        )
        if enrollment is None or enrollment.status != EnrollmentStatus.ACTIVE:
            raise StudentNotEnrolledError()

        if (
            await self._repository.get_by_assessment_and_student(
                data.assessment_id, data.student_id
            )
            is not None
        ):
            raise GradeAlreadyExistsError()

        grade = Grade(
            assessment_id=data.assessment_id, student_id=data.student_id, score=data.score
        )
        try:
            return await self._write_audited(current_user, grade, "grade.created", before=None)
        except IntegrityError as exc:
            raise GradeAlreadyExistsError() from exc

    async def get(self, current_user: User, grade_id: UUID) -> Grade:
        # my_student_id is resolved before checking whether the grade
        # exists, and both failure branches below do the same amount of
        # work — a nonexistent grade and someone else's grade must look
        # identical from the outside, not just in the response body but in
        # how long the request takes to answer (security-auditor finding,
        # docs/adr/0018).
        my_student_id: UUID | None = None
        if current_user.role == UserRole.STUDENT:
            my_student_id = await self._get_my_student_id(current_user)

        grade = await self._repository.get(grade_id)

        if current_user.role == UserRole.STUDENT:
            if grade is None or my_student_id is None or grade.student_id != my_student_id:
                raise GradeNotFoundError()
            return grade

        if grade is None:
            raise GradeNotFoundError()

        if current_user.role == UserRole.TEACHER:
            # Fail closed if the assessment is unexpectedly missing — same
            # reasoning as AssessmentService's fail-closed fix above
            # (security-auditor finding, docs/adr/0019).
            assessment = await self._assessment_repository.get(grade.assessment_id)
            if assessment is None:
                raise NotYourClassError()
            await self._check_owns_assessments_class(current_user, assessment)

        return grade

    async def list(
        self,
        current_user: User,
        *,
        limit: int,
        offset: int,
        class_id: UUID | None = None,
        student_id: UUID | None = None,
        assessment_id: UUID | None = None,
    ) -> tuple[list[Grade], int]:
        if current_user.role == UserRole.STUDENT:
            my_student_id = await self._get_my_student_id(current_user)
            if my_student_id is None:
                return [], 0
            return await self._repository.list(
                limit=limit,
                offset=offset,
                class_id=class_id,
                student_id=my_student_id,
                assessment_id=assessment_id,
            )

        if current_user.role == UserRole.TEACHER:
            my_teacher_id = await self._get_my_teacher_id(current_user)
            if my_teacher_id is None:
                return [], 0
            owned = await self._class_repository.list_by_teacher_id(my_teacher_id)
            owned_ids = {c.id for c in owned}
            if class_id is not None:
                if class_id not in owned_ids:
                    raise NotYourClassError()
                return await self._repository.list(
                    limit=limit,
                    offset=offset,
                    class_id=class_id,
                    student_id=student_id,
                    assessment_id=assessment_id,
                )
            return await self._repository.list(
                limit=limit,
                offset=offset,
                class_ids=list(owned_ids),
                student_id=student_id,
                assessment_id=assessment_id,
            )

        return await self._repository.list(
            limit=limit,
            offset=offset,
            class_id=class_id,
            student_id=student_id,
            assessment_id=assessment_id,
        )

    async def update(self, current_user: User, grade_id: UUID, data: GradeUpdate) -> Grade:
        grade = await self._repository.get(grade_id)
        if grade is None:
            raise GradeNotFoundError()

        # Fail closed if the assessment is unexpectedly missing — same
        # reasoning as the other fail-closed fixes in this file
        # (security-auditor finding, docs/adr/0019). This also used to
        # silently skip the max_score re-validation in the same branch,
        # not just the ownership check — both matter, neither should be
        # reachable-but-skipped.
        assessment = await self._assessment_repository.get(grade.assessment_id)
        if assessment is None:
            raise NotYourClassError()
        await self._check_owns_assessments_class(current_user, assessment)
        if data.score > assessment.max_score:
            raise ScoreExceedsMaxScoreError()

        before = grade.score
        grade.score = data.score
        return await self._write_audited(current_user, grade, "grade.updated", before=before)

    async def set_score(
        self, current_user: User, assessment_id: UUID, student_id: UUID, score: Decimal
    ) -> tuple[Grade, bool]:
        """Create-or-update one gradebook cell (PUT /assessments/{id}/grades/
        {student_id}, docs/adr/0032). Returns the grade and whether it was
        created, so the router can answer 201 vs 200. Audited, atomically.

        Built for a grid editor that only knows (assessment, student), never
        a grade id: no create-vs-update branching on the client, and two
        tabs filling the same empty cell can't produce a duplicate 409.

        Check order is part of the contract: assessment exists → caller
        teaches its class → student exists → score within max → (creating
        only) student actively enrolled. Max score comes before enrollment
        here, unlike create(): the score is the thing being set, so its own
        validity is reported first."""
        assessment = await self._assessment_repository.get(assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()
        await self._check_owns_assessments_class(current_user, assessment)

        if await self._student_repository.get(student_id) is None:
            raise StudentNotFoundError()
        if score > assessment.max_score:
            raise ScoreExceedsMaxScoreError()

        # Two attempts: a concurrent request can change the cell between our
        # read and our write. Each way that happens has one right answer,
        # and the second attempt re-reads and takes it (security review F3).
        for _ in range(2):
            existing = await self._repository.get_by_assessment_and_student(assessment_id, student_id)
            if existing is not None:
                # Updating doesn't re-check enrollment, same as PATCH
                # /grades/{id}: a grade recorded while enrolled stays
                # correctable after a drop.
                before = existing.score
                existing.score = score
                try:
                    grade = await self._write_audited(current_user, existing, "grade.updated", before=before)
                    return grade, False
                except StaleDataError:
                    # Cleared by another request after we read it: the UPDATE
                    # matched no row. Re-read; it's now a create.
                    continue

            enrollment = await self._enrollment_repository.get_by_student_and_class(
                student_id, assessment.class_id
            )
            if enrollment is None or enrollment.status != EnrollmentStatus.ACTIVE:
                raise StudentNotEnrolledError()
            try:
                grade = await self._write_audited(
                    current_user,
                    Grade(assessment_id=assessment_id, student_id=student_id, score=score),
                    "grade.created",
                    before=None,
                )
                return grade, True
            except IntegrityError as exc:
                constraint = _constraint_name(exc)
                # Something it pointed at was deleted mid-request: say what.
                if constraint == "grades_assessment_id_fkey":
                    raise AssessmentNotFoundError() from exc
                if constraint == "grades_student_id_fkey":
                    raise StudentNotFoundError() from exc
                # Otherwise (uq_grades_assessment_student, or unattributable):
                # a concurrent request inserted this cell first. Re-read and
                # apply this score to its row — "this cell = score" is still
                # achievable, so a 409 would be the wrong answer.
                continue

        # The cell kept changing under us twice: report the conflict.
        raise GradeAlreadyExistsError()

    async def clear_score(self, current_user: User, assessment_id: UUID, student_id: UUID) -> None:
        """Make one gradebook cell ungraded (DELETE /assessments/{id}/grades/
        {student_id}, docs/adr/0032). Idempotent: already ungraded is fine.
        Audited, atomically.

        Same assessment-exists and class-ownership checks as set_score, so
        clearing is never easier than entering. And only while the student
        is actively enrolled: re-entering a grade needs an active enrollment,
        so this keeps every clear reversible (security review F1)."""
        assessment = await self._assessment_repository.get(assessment_id)
        if assessment is None:
            raise AssessmentNotFoundError()
        await self._check_owns_assessments_class(current_user, assessment)

        grade = await self._repository.get_by_assessment_and_student(assessment_id, student_id)
        if grade is None:
            return
        enrollment = await self._enrollment_repository.get_by_student_and_class(
            student_id, assessment.class_id
        )
        if enrollment is None or enrollment.status != EnrollmentStatus.ACTIVE:
            raise StudentNotEnrolledError()
        await self._write_audited(current_user, grade, "grade.cleared", before=grade.score, delete=True)

    async def _check_owns_class(self, current_user: User, cls: Class) -> None:
        # Distinct from _check_owns_assessments_class above — that one
        # starts from an Assessment and resolves its Class; the gradebook
        # already has the Class in hand, so this small local helper takes
        # it directly rather than round-tripping through a fake Assessment.
        if current_user.role != UserRole.TEACHER:
            return
        my_teacher_id = await self._get_my_teacher_id(current_user)
        if my_teacher_id is None or cls.teacher_id != my_teacher_id:
            raise NotYourClassError()

    async def get_class_gradebook(self, current_user: User, class_id: UUID) -> ClassGradebookRead:
        cls = await self._class_repository.get(class_id)
        if cls is None:
            raise ClassNotFoundError()
        await self._check_owns_class(current_user, cls)

        assessments = await self._assessment_repository.list_by_class_id(class_id)
        # ACTIVE only — matches Stage 7's existing "grading requires active
        # enrollment" rule (StudentNotEnrolledError above). A DROPPED or
        # COMPLETED student's grades still exist as Grade rows but don't
        # appear in this view — confirmed scope, not an oversight.
        enrollments = await self._enrollment_repository.list_by_class_id(
            class_id, status=EnrollmentStatus.ACTIVE
        )
        students = await self._student_repository.list_by_ids(
            [e.student_id for e in enrollments]
        )
        students_by_id = {s.id: s for s in students}

        grades = await self._repository.list_by_assessment_ids([a.id for a in assessments])
        grade_map = {(g.student_id, g.assessment_id): g.score for g in grades}

        rows = [
            GradebookStudentRow(
                student_id=student.id,
                student_number=student.student_number,
                first_name=student.first_name,
                last_name=student.last_name,
                scores={a.id: grade_map.get((student.id, a.id)) for a in assessments},
            )
            for student in sorted(
                (students_by_id[e.student_id] for e in enrollments if e.student_id in students_by_id),
                key=lambda s: (s.last_name, s.first_name),
            )
        ]
        columns = [
            GradebookAssessmentColumn(
                assessment_id=a.id, name=a.name, type=a.type, max_score=a.max_score, date=a.date
            )
            for a in assessments
        ]
        return ClassGradebookRead(class_id=class_id, assessments=columns, students=rows)

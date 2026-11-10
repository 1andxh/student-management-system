from sms.core.exceptions import ConflictError, NotFoundError


class AssessmentNotFoundError(NotFoundError):
    message = "Assessment not found."


class GradeNotFoundError(NotFoundError):
    message = "Grade not found."


class AssessmentHasGradesError(ConflictError):
    # Grades reference their assessment ON DELETE RESTRICT: academic records
    # never vanish as a side effect. The caller clears them first.
    message = "This assessment has grades. Clear them before deleting it."


class AssessmentMaxBelowScoresError(ConflictError):
    # Lowering max_score below a score already given would leave that score
    # above its maximum (averages over 100%). The caller lowers it first.
    message = "Some scores are above the new maximum. Lower them first."


class GradeAlreadyExistsError(ConflictError):
    message = "This student already has a grade for this assessment."


class ScoreExceedsMaxScoreError(ConflictError):
    message = "Score cannot exceed the assessment's max score."


class StudentNotEnrolledError(ConflictError):
    message = "This student is not actively enrolled in this assessment's class."

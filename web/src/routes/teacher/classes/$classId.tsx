import { useQueries } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { AssessmentsPanel } from "../../../components/teacher/assessments-panel";
import { GradebookGrid } from "../../../components/teacher/gradebook";
import { ChevronLeftIcon } from "../../../components/icons";
import { EmptyState } from "../../../components/ui/empty-state";
import { Notice } from "../../../components/ui/notice";
import { PageHeader } from "../../../components/ui/page-header";
import { Skeleton } from "../../../components/ui/skeleton";
import { Tab, TabList, TabPanel, Tabs } from "../../../components/ui/tabs";
import { classes } from "../../../lib/queries";
import { useSchoolDirectory } from "../../../lib/school";

type ClassTab = "gradebook" | "assessments";

export const Route = createFileRoute("/teacher/classes/$classId")({
  // The open tab lives in the URL (?tab=assessments): reload, back button
  // and a shared link all land on the same view.
  validateSearch: (search: Record<string, unknown>): { tab?: ClassTab } =>
    search.tab === "assessments" ? { tab: "assessments" } : {},
  component: ClassPage,
});

function ClassPage() {
  const { classId } = Route.useParams();
  const { tab = "gradebook" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [cls, gradebook, assessments] = useQueries({
    queries: [classes.detail(classId), classes.gradebook(classId), classes.assessments(classId)],
  });
  const directory = useSchoolDirectory();
  const label = cls.data ? directory.labelFor(cls.data) : null;

  // 403 (not this teacher's class) or 404: say so plainly.
  const failure = cls.error ?? gradebook.error;

  return (
    <>
      <Link
        to="/teacher/classes"
        className="-ml-1 mb-4 inline-flex items-center gap-1 rounded-md px-1 text-small font-medium text-ink-3 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <ChevronLeftIcon className="size-4" />
        My classes
      </Link>
      {label ? (
        <PageHeader title={label.subject} description={[label.group, label.room, label.term && `${label.term} term`].filter(Boolean).join(" · ")} />
      ) : (
        <Skeleton className="h-10 w-64" />
      )}

      {failure ? (
        <div className="mt-8">
          <Notice tone="error" title={failure.message} />
        </div>
      ) : (
        <Tabs className="mt-8" selectedKey={tab} onSelectionChange={(key) => void navigate({ search: key === "assessments" ? { tab: "assessments" } : {}, replace: true })}>
          <div className="max-w-xs">
            <TabList aria-label="Class views">
              <Tab id="gradebook">Gradebook</Tab>
              <Tab id="assessments">Assessments</Tab>
            </TabList>
          </div>
          <TabPanel id="gradebook">
            {!gradebook.data ? (
              <Skeleton className="h-64 w-full rounded-lg" />
            ) : gradebook.data.students.length === 0 ? (
              <div className="rounded-lg bg-surface shadow-card">
                <EmptyState title="No students in this class yet" description="Students appear here once they’re enrolled, usually by being assigned to the class’s section." />
              </div>
            ) : gradebook.data.assessments.length === 0 ? (
              <div className="rounded-lg bg-surface shadow-card">
                <EmptyState title="No assessments yet" description="Add an assessment to start grading." />
              </div>
            ) : (
              <GradebookGrid classId={classId} gradebook={gradebook.data} />
            )}
          </TabPanel>
          <TabPanel id="assessments">
            {assessments.data ? (
              <AssessmentsPanel classId={classId} assessments={assessments.data} gradebook={gradebook.data} />
            ) : (
              <Skeleton className="h-48 w-full rounded-lg" />
            )}
          </TabPanel>
        </Tabs>
      )}
    </>
  );
}

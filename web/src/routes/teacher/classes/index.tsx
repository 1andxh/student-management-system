import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ClassCard } from "../../../components/teacher/class-card";
import { EmptyState } from "../../../components/ui/empty-state";
import { PageHeader } from "../../../components/ui/page-header";
import { Skeleton } from "../../../components/ui/skeleton";
import { teacher } from "../../../lib/queries";
import { useSchoolDirectory } from "../../../lib/school";

export const Route = createFileRoute("/teacher/classes/")({
  component: MyClasses,
});

function MyClasses() {
  const myClasses = useQuery(teacher.myClasses());
  const directory = useSchoolDirectory();
  const loading = myClasses.isPending || directory.isPending;

  return (
    <>
      <PageHeader title="My classes" description="Rosters, assessments and gradebooks." />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {loading
          ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28 w-full rounded-lg" />)
          : myClasses.data?.map((cls) => <ClassCard key={cls.id} classId={cls.id} label={directory.labelFor(cls)} />)}
      </div>
      {myClasses.data?.length === 0 && (
        <div className="mt-8 rounded-lg bg-surface shadow-card">
          <EmptyState title="You aren’t teaching any classes yet" description="An admin assigns classes to teachers." />
        </div>
      )}
    </>
  );
}

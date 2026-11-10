import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Form } from "react-aria-components";

import { Button } from "../../components/ui/button";
import { Notice } from "../../components/ui/notice";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import { TextField } from "../../components/ui/text-field";
import { toast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import type { components } from "../../lib/api-schema";
import { teacher } from "../../lib/queries";

export const Route = createFileRoute("/teacher/details")({
  component: MyDetails,
});

type Teacher = components["schemas"]["TeacherRead"];
type ChangeRequest = components["schemas"]["TeacherChangeRequestRead"];
type Field = "first_name" | "last_name" | "email";

const FIELD_LABEL: Record<Field, string> = { first_name: "First name", last_name: "Last name", email: "Email" };
const longDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" });
const when = (iso: string) => longDate.format(new Date(iso));

/**
 * A teacher's own record. They can't edit it directly (staff data, ADR
 * 0014): they request changes and an admin approves them. Only one request
 * can be pending at a time (enforced by the database), so while one is,
 * the form is replaced by what's pending — offering a form would only
 * invite a 409.
 */
function MyDetails() {
  const [me, requests] = useQueries({ queries: [teacher.me(), teacher.myChangeRequests()] });
  const pending = requests.data?.find((r) => r.status === "pending");
  const history = requests.data?.filter((r) => r.status !== "pending") ?? [];

  return (
    <>
      <PageHeader title="My details" description="Your record as the school holds it. Changes go to an admin for approval." />
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="space-y-6">
          {me.data ? <RecordCard me={me.data} /> : <Skeleton className="h-40 w-full rounded-lg" />}
          {me.data && requests.data && (pending ? <PendingCard request={pending} /> : <RequestForm me={me.data} />)}
        </div>
        <section aria-labelledby="request-history">
          <h2 id="request-history" className="text-small font-medium text-ink-2">
            Past requests
          </h2>
          <div className="mt-3 rounded-lg bg-surface shadow-card">
            {history.length === 0 ? (
              <p className="px-5 py-6 text-small text-ink-3">None yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {history.map((r) => (
                  <li key={r.id} className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <StatusLabel status={r.status} />
                      <span className="text-caption text-ink-3">{when(r.reviewed_at ?? r.created_at)}</span>
                    </div>
                    <Changes request={r} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function RecordCard({ me }: { me: Teacher }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 rounded-lg bg-surface p-6 shadow-card sm:grid-cols-2">
      {[
        ["Name", `${me.first_name} ${me.last_name}`],
        ["Email", me.email],
        ["Teaching since", when(`${me.hire_date}T00:00:00`)],
      ].map(([term, value]) => (
        <div key={term}>
          <dt className="text-small text-ink-3">{term}</dt>
          <dd className="mt-0.5 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatusLabel({ status }: { status: ChangeRequest["status"] }) {
  const style = { pending: "bg-warn", approved: "bg-ok", rejected: "bg-red-pen" }[status];
  const text = { pending: "Pending review", approved: "Approved", rejected: "Not approved" }[status];
  return (
    <span className="inline-flex items-center gap-2 text-small font-medium">
      <span aria-hidden="true" className={`size-2 rounded-full ${style}`} />
      {text}
    </span>
  );
}

function Changes({ request }: { request: ChangeRequest }) {
  return (
    <ul className="mt-1.5 space-y-0.5 text-small text-ink-2">
      {Object.entries(request.proposed_changes).map(([field, value]) => (
        <li key={field}>
          {FIELD_LABEL[field as Field] ?? field} → <span className="font-medium text-ink">{value}</span>
        </li>
      ))}
    </ul>
  );
}

function PendingCard({ request }: { request: ChangeRequest }) {
  return (
    <Notice tone="warning" title={`Change request pending review since ${when(request.created_at)}`}>
      <Changes request={request} />
      <p className="mt-2">You can send another request once an admin has reviewed this one.</p>
    </Notice>
  );
}

function RequestForm({ me }: { me: Teacher }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: (body: Partial<Record<Field, string>>) => unwrap(api.POST("/teachers/me/change-requests", { body })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teacher.myChangeRequests().queryKey });
      toast({ tone: "success", title: "Change request sent", description: "An admin will review it." });
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // Send only what actually changed: the request shows the admin a diff,
    // not a copy of the whole record.
    const changes: Partial<Record<Field, string>> = {};
    for (const field of ["first_name", "last_name", "email"] as const) {
      const value = String(data.get(field) ?? "").trim();
      if (value && value !== me[field]) changes[field] = value;
    }
    setError(null);
    if (Object.keys(changes).length === 0) {
      setError("Change at least one field to send a request.");
      return;
    }
    submit.mutate(changes);
  }

  return (
    <section aria-labelledby="request-changes" className="rounded-lg bg-surface p-6 shadow-card">
      <h2 id="request-changes" className="font-semibold">
        Request a change
      </h2>
      <p className="mt-1 text-small text-ink-3">Edit what’s wrong; only the fields you change are sent.</p>
      <Form onSubmit={onSubmit} className="mt-5 flex flex-col gap-4">
        {error && <Notice tone="error" title={error} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First name" name="first_name" defaultValue={me.first_name} autoComplete="given-name" isRequired />
          <TextField label="Last name" name="last_name" defaultValue={me.last_name} autoComplete="family-name" isRequired />
        </div>
        <TextField label="Email" name="email" type="email" defaultValue={me.email} autoComplete="email" autoCapitalize="off" spellCheck="false" isRequired />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" isPending={submit.isPending}>
            Send request
          </Button>
        </div>
      </Form>
    </section>
  );
}

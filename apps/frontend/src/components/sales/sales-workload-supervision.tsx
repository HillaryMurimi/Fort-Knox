"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Alert, Button, Dialog, StatusBadge } from "@/components/ui";
import {
  salesAgentClient as client,
  type AgentRun,
} from "@/lib/data/sales-agents";

const field =
  "mt-1 w-full min-w-0 rounded-lg border border-border bg-background p-2 text-sm";
const label = (value: string) => value.replaceAll("_", " ");
export function WorkloadOverview({
  select,
}: {
  select: (status: string) => void;
}) {
  const auth = useAuth(),
    allowed = !auth.isDevMode && auth.roles.includes("SUPER_ADMIN");
  const query = useQuery({
    queryKey: ["sales-agents", auth.user?._id, allowed, "workload-overview"],
    queryFn: client.workloadOverview,
    enabled: allowed,
    refetchInterval: 15000,
    retry: false,
  });
  if (!allowed) return null;
  return (
    <section
      aria-label="Workload supervision"
      className="min-w-0 space-y-4 rounded-2xl border bg-card p-5"
    >
      <div>
        <h2 className="text-xl font-semibold">Workload supervision</h2>
        <p className="text-sm text-muted-foreground">
          Durable stages, bounded recovery and accountable internal review.
        </p>
      </div>
      {query.isLoading && (
        <p role="status">Loading worker and workload state…</p>
      )}
      {query.error ? (
        <Alert>
          {query.error.message}
          <Button variant="link" onClick={() => void query.refetch()}>
            Refresh workload health
          </Button>
        </Alert>
      ) : (
        query.data && (
          <>
            <p className="text-sm">
              Worker: {label(query.data.worker.status)} · observed{" "}
              {new Date(query.data.observedAt).toLocaleTimeString()}
            </p>
            <p className="text-xs text-muted-foreground">
              A recent heartbeat confirms worker presence, not completion of any
              particular task.
            </p>
            <p className="text-xs text-muted-foreground">
              {query.data.sample.complete
                ? "All retained workloads"
                : `Latest ${query.data.sample.limit} workloads only — totals are incomplete`}
              . Operational events cover the last 24 hours
              {!query.data.metrics.complete &&
                " (event cap reached; incomplete)"}
              .
            </p>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Stale leases", query.data.health.staleLeases],
                ["Recovery backlog", query.data.health.recoveryBacklog],
                ["Terminal failures", query.data.health.deadLetters],
                [
                  "Oldest approval wait (minutes)",
                  Math.floor(query.data.health.oldestApprovalWaitMs / 60000),
                ],
                ["Lease expirations", query.data.metrics.leaseExpirations],
                ["Recovery decisions", query.data.metrics.recoveryAttempts],
                ["Exhausted retries", query.data.metrics.retryExhaustion],
                ["Escalations", query.data.metrics.escalations],
                [
                  "Evidence invalidations",
                  query.data.metrics.evidenceInvalidations,
                ],
                ["Heartbeat failures", query.data.metrics.heartbeatFailures],
                [
                  "Stale worker rejections",
                  query.data.metrics.staleWorkerRejections,
                ],
                [
                  "Average queue latency (ms)",
                  query.data.metrics.queueLatencyMs ?? "Unavailable",
                ],
                [
                  "Average stage latency (ms)",
                  query.data.metrics.stageLatencyMs ?? "Unavailable",
                ],
                [
                  "Average recovery time (ms)",
                  query.data.metrics.workerRecoveryMs ?? "Unavailable",
                ],
              ].map(([name, value]) => (
                <div key={name} className="min-w-0">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => select("")}>
                All supervised workloads
              </Button>
              {query.data.counts.map((item) => (
                <Button
                  key={item._id}
                  variant="outline"
                  className="h-auto whitespace-normal text-left"
                  onClick={() => select(item._id)}
                >
                  {label(item._id)} · {item.count}
                </Button>
              ))}
            </div>
            {query.data.counts.length === 0 && (
              <p>
                No supervised workloads yet. Opt in when queueing a task after
                enabling the supervision service.
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
export function WorkloadDetail({ run }: { run: AgentRun }) {
  const auth = useAuth(),
    cache = useQueryClient(),
    allowed = !auth.isDevMode && auth.roles.includes("SUPER_ADMIN");
  const [page, setPage] = useState(1),
    [action, setAction] = useState(""),
    [pending, setPending] = useState<{
      action: string;
      reason: string;
      assignedTo?: string;
      revision: number;
      commandId: string;
    } | null>(null);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const history = useQuery({
    queryKey: [
      "sales-agents",
      auth.user?._id,
      allowed,
      run._id,
      "history",
      page,
      run.supervision?.revision,
    ],
    queryFn: () => client.workloadHistory(run._id, page),
    enabled: allowed && !!run.supervision,
    retry: false,
  });
  const s = run.supervision;
  if (!allowed || !s) return null;
  const uncertain =
    ["PROVIDER", "REVALIDATING"].includes(s.stage) ||
    s.failureClass === "OUTCOME_UNKNOWN";
  const terminal = ["COMPLETED", "CANCELLED", "FAILED"].includes(run.status);
  const actions = terminal
    ? []
    : [
        ...([
          "QUEUED",
          "RUNNING",
          "RETRY_SCHEDULED",
          "AWAITING_APPROVAL",
        ].includes(run.status)
          ? ["PAUSE"]
          : []),
        ...(run.status === "PAUSED" && !uncertain ? ["RESUME"] : []),
        ...(run.status === "RETRY_SCHEDULED" && !uncertain ? ["RETRY"] : []),
        "REASSIGN",
        "ESCALATE",
        "CANCEL",
        ...(["ESCALATED", "BLOCKED"].includes(run.status) ? ["CLOSE"] : []),
      ];
  async function confirm() {
    if (!pending || !s) return;
    setBusy(true);
    setMessage("");
    try {
      const result = (await client.control(run._id, pending)) as {
        status: string;
        cancellationCannotRecallProvider?: boolean;
      };
      setPending(null);
      setMessage(
        `Recorded ${label(result.status)}.${result.cancellationCannotRecallProvider ? " Provider outcome remains unknown; no call was recalled or repeated." : " No customer message or financial operation was initiated."}`,
      );
      await cache.invalidateQueries({ queryKey: ["sales-agents"] });
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Control failed. Refresh before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Workload stage and recovery"
      className="min-w-0 space-y-4 rounded-xl border p-4"
    >
      <h3 className="font-semibold">Stage &amp; recovery</h3>
      <div className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
        <p>
          Stage: <strong>{label(s.stage)}</strong>
        </p>
        <p>
          Generation {s.generation} · attempt {run.attempt}/{s.maxAttempts}
        </p>
        <p className="break-all">Administrator owner: {s.assignedTo}</p>
        <p>
          Policy revision {s.configRevision} · state revision {s.revision}
        </p>
        <p>Deadline: {new Date(s.deadlineAt).toLocaleString()}</p>
        <p>
          Lease:{" "}
          {run.leaseUntil
            ? new Date(run.leaseUntil).toLocaleString()
            : "No active lease"}
        </p>
      </div>
      {s.failureClass && (
        <Alert>
          Recovery decision: {label(s.failureClass)}
          {uncertain &&
            ". Provider outcome is unknown. Automatic retry and resume are prohibited; inspect the originating provider record before closing."}
        </Alert>
      )}
      {message && (
        <p role="status" className="break-words">
          {message}
        </p>
      )}
      {!!actions.length && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setPending({
              action,
              revision: s.revision,
              commandId: crypto.randomUUID(),
              reason: String(form.get("reason")),
              ...(action === "REASSIGN"
                ? { assignedTo: String(form.get("assignedTo")) }
                : {}),
            });
          }}
        >
          <label className="block text-sm">
            Workload operation
            <select
              aria-label="Workload operation"
              required
              className={field}
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              <option value="">Choose an operation</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {label(a)}
                </option>
              ))}
            </select>
          </label>
          {action === "REASSIGN" && (
            <label className="block text-sm">
              Active platform administrator ID
              <input
                name="assignedTo"
                required
                pattern="[a-fA-F0-9]{24}"
                className={field}
              />
            </label>
          )}
          <label className="block text-sm">
            Operational reason
            <input
              name="reason"
              required
              minLength={5}
              maxLength={500}
              className={field}
            />
          </label>
          <Button type="submit" variant="outline" disabled={busy || !action}>
            Review workload operation
          </Button>
        </form>
      )}
      <Dialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!busy && !open) setPending(null);
        }}
        title="Confirm workload operation"
        description="This action uses the displayed revision. A newer worker or administrator update will reject it."
      >
        <p className="break-words">
          {pending ? label(pending.action) : ""}: {pending?.reason}
        </p>
        <p className="my-3 text-sm">
          Pausing or cancelling cannot recall a provider call already started.
          Unknown outcomes require manual reconciliation. Retry never bypasses
          evidence, budget or permission checks.
        </p>
        {message && <p role="alert" className="mb-3 break-words text-sm">{message}</p>}
        <Button disabled={busy} onClick={() => void confirm()}>
          {busy ? "Recording…" : "Confirm operation"}
        </Button>
      </Dialog>
      <h4 className="font-semibold">Stage and assignment audit</h4>
      {history.isLoading && <p role="status">Loading stage history…</p>}
      {history.error ? (
        <Alert>
          {history.error.message}
          <Button variant="link" onClick={() => void history.refetch()}>
            Retry stage history
          </Button>
        </Alert>
      ) : (
        <ol className="space-y-3">
          {history.data?.items.map((event) => (
            <li
              key={event._id}
              className="min-w-0 border-l-2 border-border pl-3 text-sm"
            >
              <p className="break-words">
                {event.action.replace("sales.workload.", "")}
              </p>
              <time>{new Date(event.occurredAt).toLocaleString()}</time>
              {typeof event.metadata.stage === "string" && (
                <span className="ml-2">
                  <StatusBadge status={event.metadata.stage} domain="sales" />
                </span>
              )}
              {typeof event.metadata.reason === "string" && (
                <p className="break-words">{event.metadata.reason}</p>
              )}
              {typeof event.metadata.decision === "string" && (
                <p>{label(event.metadata.decision)}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage((p) => p - 1)}
        >
          Newer events
        </Button>
        <span>Page {page}</span>
        <Button
          variant="outline"
          disabled={!history.data?.hasMore || !!history.error}
          onClick={() => setPage((p) => p + 1)}
        >
          Older events
        </Button>
      </div>
    </section>
  );
}

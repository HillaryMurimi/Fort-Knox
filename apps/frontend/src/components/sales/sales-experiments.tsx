"use client";

import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Alert, Button, StatusBadge } from "@/components/ui";
import {
  revenueClient, revenueMoney, type Currency, type DemoProgress, type ExperimentDesign, type ExperimentRecord,
} from "@/lib/data/sales-revenue";

const field = "mt-1 block w-full min-w-0 rounded-lg border border-border bg-background p-2.5 text-sm";
const columns = "grid min-w-0 gap-4 sm:grid-cols-2";
const textFields = [
  ["name", "Experiment name", 4, 100],
  ["hypothesis", "Hypothesis", 12, 500],
  ["audience", "Eligible audience", 12, 500],
  ["exclusions", "Exclusions", 12, 500],
  ["control", "A · Control", 4, 240],
  ["treatment", "B · Treatment", 4, 240],
  ["baselineSource", "Baseline source or assumption", 12, 500],
  ["stopCriteria", "Safety stop criteria", 12, 500],
] as const;
const read = (data: FormData, name: string) => String(data.get(name) ?? "").trim();
const errorText = (error: unknown) => error instanceof Error ? error.message : "Request failed. Please try again.";

function Proposal({ saved, cancel }: { saved: () => void; cancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const command = useRef<{ payload: string; id: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const design: ExperimentDesign = {
      name: read(data, "name"), hypothesis: read(data, "hypothesis"),
      audience: read(data, "audience"), exclusions: read(data, "exclusions"),
      control: read(data, "control"), treatment: read(data, "treatment"),
      baselineSource: read(data, "baselineSource"), stopCriteria: read(data, "stopCriteria"),
      currency: read(data, "currency") as Currency, enrollmentDays: Number(data.get("enrollmentDays")),
      baselineBps: Number(data.get("baselineBps")), minimumLiftBps: Number(data.get("minimumLiftBps")),
    };
    if (design.baselineBps + design.minimumLiftBps >= 10000)
      return setError("The baseline plus the minimum lift must be below 10,000 basis points.");
    if (design.control.toLowerCase() === design.treatment.toLowerCase())
      return setError("Describe two different variants.");
    setBusy(true);
    setError("");
    try {
      const payload = JSON.stringify(design);
      if (command.current?.payload !== payload) command.current = { payload, id: crypto.randomUUID() };
      await revenueClient.propose(command.current.id, design);
      saved();
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="space-y-4 border-t pt-4 text-sm">
    <p>Describe the proposed experience without customer details. Once submitted, the design is fixed.</p>
    <fieldset disabled={busy} className={columns}>
      {textFields.map(([name, label, minLength, maxLength]) => <label key={name}>{label}
        <textarea className={field} name={name} rows={2} required minLength={minLength} maxLength={maxLength} />
        <span className="text-xs text-muted-foreground">At least {minLength} characters</span>
      </label>)}
      <label>Baseline conversion (bps)<input className={field} required name="baselineBps" type="number" min={1} max={9999} /></label>
      <label>Minimum lift (bps)<input className={field} required name="minimumLiftBps" type="number" min={1} max={9999} /></label>
      <label>Enrollment days<input className={field} required name="enrollmentDays" type="number" min={1} max={90} /></label>
      <label>Outcome currency<select className={field} name="currency">
        {["KES", "USD", "GHS", "ZAR", "NGN"].map(c => <option key={c}>{c}</option>)}
      </select></label>
    </fieldset>
    <p className="text-muted-foreground">100 basis points (bps) equal one percentage point. The server calculates the required sample for each group. Another administrator must review the design.</p>
    {error && <Alert tone="destructive">{error}</Alert>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit design"}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancel</Button>
    </div>
  </form>;
}

const closure = {
  STOPPED: "An administrator stopped this rehearsal.",
  WINDOW_CLOSED: "The assignment window has closed.",
  SAMPLE_REACHED: "Both groups reached the planned sample.",
  DEMO_LIMIT: "The demo limit was reached before the full sample.",
};

function AssignmentRehearsal({ item, progress }: { item: ExperimentRecord; progress: DemoProgress }) {
  const auth = useAuth(), cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ count: number; id: string } | null>(null);
  const count = progress.control + progress.treatment;
  async function act(stop: boolean) {
    if (busy || progress.closedReason) return;
    setBusy(true);
    setError("");
    try {
      if (stop) await revenueClient.rehearse(item._id, item.designHash, { action: "STOP" });
      else {
        if (pending.current?.count !== count) pending.current = { count, id: crypto.randomUUID() };
        await revenueClient.rehearse(item._id, item.designHash, {
          action: "ASSIGN_NEXT", expectedCount: count, commandId: pending.current.id,
        });
      }
      setConfirm(false);
    } catch (err) { setError(errorText(err)); }
    finally {
      await cache.invalidateQueries({ queryKey: ["sales-revenue", auth.user?._id, true, "experiments"] });
      setBusy(false);
    }
  }
  return <section aria-label="Assignment rehearsal" className="space-y-3 rounded-xl border border-border p-4">
    <h4 className="font-medium">Assignment rehearsal · Demo only</h4>
    <p className="text-muted-foreground">Uses synthetic organizations. No customer sees a variant. Counts show assignments only.</p>
    <dl className={columns}>
      {([["A · Control", progress.control], ["B · Treatment", progress.treatment]] as const).map(([label, value]) =>
        <div key={label} className="rounded-lg bg-muted p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-lg font-medium tabular-nums">{value}</dd>
        </div>)}
    </dl>
    <p role="status">{count} of {progress.limit} demo slots assigned</p>
    {progress.closedReason ? <p>{closure[progress.closedReason]}</p> : <>
      <p>{progress.closesAt ? "Window ends " + new Date(progress.closesAt).toUTCString()
        : "The first assignment starts the " + item.plan.design.enrollmentDays + "-day window."}</p>
      {confirm && <p>Stopping is final. Previous assignments stay on record.</p>}
      <div className="flex flex-wrap gap-2">
        {confirm ? <>
          <Button type="button" disabled={busy} onClick={() => void act(true)}>Confirm stop</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
        </> : <>
          <Button type="button" disabled={busy} onClick={() => void act(false)}>Assign next demo</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(true)}>Stop rehearsal</Button>
        </>}
      </div>
    </>}
    {error && <Alert tone="destructive">{error}</Alert>}
  </section>;
}

export function DesignReview({ item, saved }: { item: ExperimentRecord; saved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { plan } = item, { design } = plan;
  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const decision = read(data, "decision");
    if (decision !== "APPROVED" && decision !== "REJECTED") return;
    setBusy(true);
    setError("");
    try {
      await revenueClient.decide(item._id, item.designHash, decision, read(data, "reason"));
      saved();
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <details className="min-w-0 border-t py-4 text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer font-medium">
      <span className="mr-2">{design.name}</span>
      <StatusBadge status={item.status} domain="sales" />
    </summary>
    <div className="mt-4 space-y-4">
      <div className="rounded-xl bg-muted p-4">
        <p className="text-lg font-medium tabular-nums">{plan.perArm.toLocaleString("en-US")} organizations per group</p>
        <p>{plan.perArm * 2} total at a 1:1 split. Two-sided {plan.alphaBps / 100}% significance level and {plan.powerBps / 100}% power.</p>
        <p>Baseline {design.baselineBps / 100}%, minimum lift {design.minimumLiftBps / 100} percentage points.</p>
        <p>Stop enrollment at the planned sample or after {design.enrollmentDays} days, whichever comes first. Allow {plan.followUpDays} days of follow-up per organization. An incomplete sample cannot establish a winner.</p>
        <p>Spending limit {revenueMoney(plan.budgetMinor, design.currency)}.</p>
      </div>
      <dl className={columns}>
        {textFields.map(([name, label]) => <div key={name} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap">{design[name]}</dd></div>)}
      </dl>
      <p className="text-xs text-muted-foreground">Proposed by {item.requestedBy} · {item.createdAt.slice(0, 10)} UTC</p>
      <p className="break-all font-mono text-xs">Design v{plan.version} · {item.designHash}</p>
      {item.status !== "PENDING_REVIEW" ? <p>Reviewed by {item.reviewedBy} · {item.reviewedAt?.slice(0, 10)} UTC<br />{item.reason}</p>
        : !item.canReview ? <p>A different platform administrator must review your proposal.</p>
        : <form onSubmit={review} className="space-y-3">
          <label className="block">Decision<select className={field} required name="decision" defaultValue="">
            <option value="" disabled>Choose a decision</option><option value="APPROVED">Approve design only</option><option value="REJECTED">Reject design</option>
          </select></label>
          <label className="block">Review reason (20–500 characters)<textarea name="reason" required minLength={20} maxLength={500} className={field} /></label>
          <label className="block"><input type="checkbox" required /> I have reviewed both variants, the sample and the stopping rules. This decision is final.</label>
          {error && <Alert tone="destructive">{error}</Alert>}
          <Button type="submit" disabled={busy}>{busy ? "Recording…" : "Record decision"}</Button>
        </form>}
      {item.status === "APPROVED" && item.rehearsal !== undefined && (
        item.rehearsal ? <AssignmentRehearsal item={item} progress={item.rehearsal} />
          : <Alert tone="destructive">Rehearsal unavailable. Review the design and assignment evidence.</Alert>
      )}
    </div>
  </details>;
}

export function SalesExperiments() {
  const auth = useAuth(), cache = useQueryClient();
  const allowed = !auth.isDevMode && auth.roles.includes("SUPER_ADMIN");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const key = ["sales-revenue", auth.user?._id, allowed, "experiments"];
  const query = useQuery({ queryKey: [...key, page], enabled: allowed, queryFn: () => revenueClient.experiments(page), retry: false });
  if (!allowed) return null;
  function saved(proposed: boolean) {
    if (proposed) { setPage(1); setCreating(false); }
    setMessage(proposed ? "Design submitted for independent review." : "Design decision recorded.");
    void cache.invalidateQueries({ queryKey: key });
  }
  return <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-7" aria-labelledby="experiment-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 id="experiment-heading" className="text-lg font-medium">A/B experiment designs</h3>
      {!creating && <Button type="button" variant="outline" disabled={!query.data || !!query.error} onClick={() => { setCreating(true); setMessage(""); }}>New design</Button>}
    </div>
    <p className="max-w-3xl text-sm text-muted-foreground">Plan a comparison of verified paid activation within 30 days of referral registration. Track new MRR separately. Approval cannot enroll customers, send messages or authorize spending.</p>
    {message && <p role="status" className="text-sm">{message}</p>}
    {creating && <Proposal saved={() => saved(true)} cancel={() => setCreating(false)} />}
    {query.isPending && <p role="status">Loading designs…</p>}
    {query.error && <Alert tone="destructive">{query.error.message} <Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry</Button></Alert>}
    {!query.error && query.data && <>
      {!query.data.items.length && <p className="text-sm">No designs on this page.</p>}
      {query.data.items.map(item => <DesignReview key={item._id + item.designHash + item.status} item={item} saved={() => saved(false)} />)}
      {(page > 1 || query.data.hasNext) && <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous designs</Button>
        <span>Page {page}</span>
        <Button variant="outline" disabled={!query.data.hasNext} onClick={() => setPage(page + 1)}>More designs</Button>
      </div>}
    </>}
  </section>;
}

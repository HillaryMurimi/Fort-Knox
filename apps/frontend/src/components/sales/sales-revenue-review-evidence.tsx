"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Alert, Button, Dialog } from "@/components/ui";
import { revenueClient, revenueMoney } from "@/lib/data/sales-revenue";
import type { AgentRun } from "@/lib/data/sales-agents";

export function SalesRevenueReviewEvidence({ run }: { run: AgentRun }) {
  const auth = useAuth(),
    allowed = !auth.isDevMode && auth.roles.includes("SUPER_ADMIN");
  const [source, setSource] = useState("");
  const evidence = useQuery({
    queryKey: [
      "sales-revenue",
      auth.user?._id,
      allowed,
      "agent-source",
      source,
    ],
    queryFn: () => revenueClient.movementSource(source),
    enabled: allowed && !!source,
    retry: false,
  });
  const snapshot = run.revenueEvidence;
  if (!allowed || !snapshot) return null;
  return (
    <section
      className="min-w-0 space-y-4"
      aria-label="Verified revenue review evidence"
    >
      <h3 className="font-semibold">Evidence bound to this proposal</h3>
      <Alert>
        Internal review only. Approval cannot send a message, change billing or
        start another agent. Evidence is rechecked before approval; changed
        evidence requires regeneration.
      </Alert>
      <p className="text-sm">
        {snapshot.month} · {snapshot.currency} ·{" "}
        {snapshot.trigger.replaceAll("_", " ")} · provider completeness:{" "}
        {snapshot.providerCompleteness.replaceAll("_", " ")}
      </p>
      <p className="text-sm">
        Recorded customer stage: {snapshot.stage}. CRM consent:{" "}
        {snapshot.consent}. Channel contact eligibility has not been evaluated.
      </p>
      <p className="break-all font-mono text-xs text-muted-foreground">
        Evidence fingerprint: {run.revenueEvidenceHash}
      </p>
      <ul className="space-y-2">
        {snapshot.sources.map((s) => (
          <li
            key={s.id}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
          >
            <span className="min-w-0 break-words">
              {s.kind.replaceAll("_", " ")} ·{" "}
              {revenueMoney(s.previousMinor, snapshot.currency)} →{" "}
              {revenueMoney(s.newMinor, snapshot.currency)}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSource(s.id)}
              aria-label={"Inspect movement " + s.id}
            >
              Inspect source
            </Button>
          </li>
        ))}
      </ul>
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Independent gates before any future customer contact
        </summary>
        <ul className="list-inside list-disc space-y-1 pt-3 text-sm">
          {snapshot.requiredBeforeContact.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </details>
      <Dialog
        open={!!source}
        onOpenChange={(open) => {
          if (!open) setSource("");
        }}
        title="Revenue proposal source"
      >
        {evidence.isLoading && <p role="status">Loading source evidence…</p>}
        {evidence.error && (
          <Alert>
            {evidence.error.message}
            <Button variant="link" onClick={() => void evidence.refetch()}>
              Retry
            </Button>
          </Alert>
        )}
        {evidence.data && (
          <div className="space-y-3 break-words text-sm">
            <p>Movement: {source}</p>
            <p>
              Invoice:{" "}
              {evidence.data.invoice?._id ??
                "No invoice for this lifecycle event"}
            </p>
            <p>
              Billing proof:{" "}
              {evidence.data.proof?.status ??
                "No payment proof for this lifecycle event"}
            </p>
            <p>
              Webhook:{" "}
              {evidence.data.webhook?.status ?? "Not a webhook transition"}
            </p>
            <p>
              This is retained source evidence, not independent provider
              completeness certification.
            </p>
          </div>
        )}
      </Dialog>
    </section>
  );
}

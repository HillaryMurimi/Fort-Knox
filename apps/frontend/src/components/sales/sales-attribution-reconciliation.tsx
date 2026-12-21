"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Alert, Button } from "@/components/ui";
import {
  revenueClient,
  type AttributionReview,
} from "@/lib/data/sales-revenue";

const labels = {
  PAYMENT_VERIFIED: "Payment",
  SUBSCRIPTION_ACTIVATED: "Subscription activation",
  ONBOARDING_COMPLETED: "Onboarding completion",
};
const reasons: Record<string, string> = {
  REGISTRATION_MISSING: "The original registration is missing.",
  COHORT_CONFLICT: "The claim differs from its registration cohort.",
  INVALID_OBSERVATION_TIME: "The claim date is missing or in the future.",
  INVOICE_UNAVAILABLE: "No qualifying invoice was found for this organization.",
  PAYMENT_UNVERIFIED:
    "The invoice lacks a fully paid, provider-confirmed amount.",
  PAYMENT_TIME_CONFLICT:
    "The recorded time does not agree with the invoice payment.",
  SIGNED_CONTRACT_UNCONFIRMED: "The signed agreement could not be matched.",
  SUBSCRIPTION_UNCONFIRMED: "The subscription could not be matched.",
  BILLING_EVENT_LINK_MISSING: "The original claim has no billing event link.",
  BILLING_EVENT_UNCONFIRMED: "The linked billing event could not be verified.",
  SETTLEMENT_DETAILS_UNCONFIRMED:
    "Check the agreement, invoice, amount and currency against the settlement.",
  PROCESSING_TIME_UNCONFIRMED:
    "Processing by the claim date could not be confirmed.",
  ACTIVATION_UNCONFIRMED:
    "The activation could not be matched to the movement ledger.",
  HISTORICAL_INVENTORY_UNAVAILABLE:
    "No unit inventory snapshot was retained at completion.",
};
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Nairobi",
  dateStyle: "medium",
  timeStyle: "short",
});

export function AttributionResults({ data }: { data: AttributionReview }) {
  return (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        {data.items.length
          ? `Claims requiring review on this page · ${data.reviewCount} of ${data.items.length}.`
          : "No retained commercial claims found."}{" "}
        Checked {date.format(new Date(data.asOf))} EAT.
      </p>
      <ul className="divide-y divide-border text-sm">
        {data.items.map((item) => (
          <li key={item.claimId} className="min-w-0 space-y-2 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong className="font-medium">{labels[item.milestone]}</strong>
              <span className="rounded-md bg-muted px-2 py-1 text-xs">
                {item.status === "MATCHED" ? "Matched" : "Review required"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {item.observedAt
                ? date.format(new Date(item.observedAt)) + " EAT"
                : "Claim time unavailable"}
            </p>
            <p className="break-all">Organization {item.organizationId}</p>
            {item.issues.length > 0 && (
              <ul className="list-disc space-y-1 pl-4">
                {item.issues.map((code) => (
                  <li key={code}>
                    {reasons[code] ?? "Review the retained evidence."}
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary className="cursor-pointer font-medium">
                Source references
              </summary>
              <dl className="mt-2 grid gap-2 rounded-lg bg-muted p-3 text-xs sm:grid-cols-3">
                {Object.entries({
                  Claim: item.claimId,
                  Invoice: item.invoiceId,
                  "Billing event": item.billingEventId,
                }).map(([label, id]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="break-all font-mono">
                      {id ?? "Unavailable"}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AttributionReconciliation() {
  const auth = useAuth();
  const allowed = !auth.isDevMode && auth.roles.includes("SUPER_ADMIN");
  const [scope, setScope] = useState<string | null>(null);
  const [cursors, setCursors] = useState<string[]>([]);
  const after = cursors.at(-1);
  const review = useQuery({
    queryKey: [
      "sales-revenue",
      auth.user?._id,
      allowed,
      "attribution",
      scope,
      after,
    ],
    queryFn: () => revenueClient.reconcileClaims(scope ?? "", after),
    enabled: allowed && scope !== null,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!allowed) return null;
  const data =
    !review.isFetching && !review.isPaused && !review.error
      ? review.data
      : undefined;
  const next = data?.nextCursor;
  return (
    <section
      aria-labelledby="attribution-heading"
      className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-7"
    >
      <h3 id="attribution-heading" className="text-xl font-medium">
        Conversion evidence
      </h3>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Check historical claims against registration and billing records across
        all dates and currencies. This review leaves invoices and campaign
        credit unchanged.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const id = String(
            new FormData(event.currentTarget).get("organizationId") ?? "",
          );
          if (scope === id && !after) void review.refetch();
          setScope(id);
          setCursors([]);
        }}
      >
        <label className="min-w-0 grow text-sm">
          Organization ID (optional)
          <input
            name="organizationId"
            pattern="[a-fA-F0-9]{24}"
            maxLength={24}
            title="Enter a 24-character hexadecimal organization ID"
            placeholder="All organizations"
            className="mt-1 block w-full min-w-0 rounded-lg border border-border bg-background p-2"
          />
        </label>
        <Button type="submit" disabled={review.isFetching}>
          Review claims
        </Button>
      </form>
      {review.isFetching && <p role="status">Checking retained evidence…</p>}
      {review.isPaused && (
        <p role="status">Waiting for a connection to check claims.</p>
      )}
      {review.error && (
        <Alert>
          Could not check conversion evidence. {review.error.message}
          <Button variant="link" onClick={() => void review.refetch()}>
            Retry review
          </Button>
        </Alert>
      )}
      {data && (
        <>
          <p className="break-all text-sm font-medium">
            {scope
              ? `Results for organization ${scope}`
              : "Results for all organizations"}
          </p>
          <AttributionResults data={data} />
        </>
      )}
      {(after || next) && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            disabled={!after || review.isFetching}
            onClick={() => setCursors((c) => c.slice(0, -1))}
          >
            Previous claims
          </Button>
          <span className="text-sm">Page {cursors.length + 1}</span>
          <Button
            variant="outline"
            disabled={!next}
            onClick={() => next && setCursors((c) => [...c, next])}
          >
            Next claims
          </Button>
        </div>
      )}
    </section>
  );
}

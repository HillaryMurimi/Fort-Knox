import { z } from "zod";

export const workloadStages = [
  "QUEUED",
  "VALIDATING",
  "CONTEXT",
  "PROVIDER",
  "REVALIDATING",
  "WAITING_APPROVAL",
  "COMPLETED",
] as const;
export type WorkloadStage = (typeof workloadStages)[number];
export const workloadControlSchema = z
  .object({
    action: z.enum([
      "PAUSE",
      "RESUME",
      "CANCEL",
      "RETRY",
      "REASSIGN",
      "ESCALATE",
      "CLOSE",
    ]),
    revision: z.number().int().nonnegative(),
    commandId: z.uuid(),
    reason: z.string().trim().min(5).max(500),
    assignedTo: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .optional(),
  })
  .strict()
  .refine(
    (v) => (v.action === "REASSIGN") === !!v.assignedTo,
    "Reassignment requires an administrator ID",
  );
export function recoveryClass(stage: WorkloadStage) {
  if (stage === "PROVIDER" || stage === "REVALIDATING")
    return "EXTERNAL_OUTCOME_UNKNOWN";
  if (stage === "WAITING_APPROVAL") return "REVALIDATION_REQUIRED";
  if (stage === "COMPLETED") return "NON_REPLAYABLE";
  return "READ_ONLY_REPLAYABLE";
}
const transientCodes = new Set([
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
  "MongoServerSelectionError",
  "WORKLOAD_LEASE_EXPIRED",
  "WORKLOAD_STAGE_TIMEOUT",
]);
export function recoveryDecision(input: {
  stage: WorkloadStage;
  code: string;
  attempt: number;
  maxAttempts: number;
  createdAt: Date;
  deadlineAt: Date;
  recoveryAgeMs: number;
  now: Date;
}) {
  if (
    input.now >= input.deadlineAt ||
    input.now.getTime() - input.createdAt.getTime() >= input.recoveryAgeMs
  )
    return "DEADLINE_EXCEEDED";
  if (recoveryClass(input.stage) === "EXTERNAL_OUTCOME_UNKNOWN")
    return "OUTCOME_UNKNOWN";
  if (input.attempt >= input.maxAttempts) return "RETRIES_EXHAUSTED";
  if (
    recoveryClass(input.stage) !== "READ_ONLY_REPLAYABLE" ||
    !transientCodes.has(input.code)
  )
    return "POLICY_DENIED";
  return "RETRY";
}
export function retryDelayMs(attempt: number, jitter: number) {
  return (
    Math.min(300000, 1000 * 2 ** Math.min(8, Math.max(1, attempt))) +
    Math.floor(Math.max(0, Math.min(1, jitter)) * 1000)
  );
}
export function validStageTransition(from: WorkloadStage, to: WorkloadStage) {
  const next: Partial<Record<WorkloadStage, WorkloadStage>> = {
    QUEUED: "VALIDATING",
    VALIDATING: "CONTEXT",
    CONTEXT: "PROVIDER",
    PROVIDER: "REVALIDATING",
    REVALIDATING: "WAITING_APPROVAL",
    WAITING_APPROVAL: "COMPLETED",
  };
  return next[from] === to;
}

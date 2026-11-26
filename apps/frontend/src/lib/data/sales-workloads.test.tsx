import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  WorkloadDetail,
  WorkloadOverview,
} from "@/components/sales/sales-workload-supervision";
import { salesAgentClient, type AgentRun } from "./sales-agents";
const mocks = vi.hoisted(() => ({
  auth: { roles: ["SUPER_ADMIN"], isDevMode: false, user: { _id: "admin" } },
  api: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));
const run: AgentRun = {
  _id: "workload",
  leadId: "lead",
  agent: "RETENTION_EXPERIENCE",
  createdAt: "2026-11-15T10:00:00Z",
  status: "ESCALATED",
  attempt: 1,
  supervision: {
    version: 1,
    revision: 4,
    generation: 1,
    stage: "PROVIDER",
    stageStartedAt: "2026-11-15T10:01:00Z",
    configRevision: 1,
    assignedTo: "owner",
    deadlineAt: "2026-11-16T10:00:00Z",
    nextAt: "2026-11-16T10:00:00Z",
    maxAttempts: 3,
    failureClass: "OUTCOME_UNKNOWN",
  },
};
const render = (item = run) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <WorkloadDetail run={item} />
    </QueryClientProvider>,
  );
describe("Supervised workload presentation and contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.roles = ["SUPER_ADMIN"];
    mocks.auth.isDevMode = false;
  });
  it("explains unknown outcomes without offering retry or resume", () => {
    const html = render();
    expect(html).toContain("Automatic retry and resume are prohibited");
    expect(html).not.toContain('value="RETRY"');
    expect(html).not.toContain('value="RESUME"');
    expect(html).toContain('value="CLOSE"');
    expect(html).toContain("Review workload operation");
    expect(html).toContain('aria-label="Workload operation"');
    expect(html).toContain("attempt 1/3");
  });
  it("offers safe queued controls and terminal history without mutation controls", () => {
    expect(
      render({
        ...run,
        status: "QUEUED",
        supervision: { ...run.supervision!, stage: "QUEUED" },
      }),
    ).toContain('value="PAUSE"');
    expect(render({ ...run, status: "COMPLETED" })).not.toContain(
      "Workload operation",
    );
  });
  it("denies delegates and development preview without API reads", () => {
    mocks.auth.roles = ["PROPERTY_MANAGER"];
    expect(render()).toBe("");
    mocks.auth.roles = ["SUPER_ADMIN"];
    mocks.auth.isDevMode = true;
    expect(render()).toBe("");
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("shows loading instead of invented health or worker availability", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <WorkloadOverview select={() => undefined} />
      </QueryClientProvider>,
    );
    expect(html).toContain("Loading worker and workload state");
    expect(html).not.toContain("RECENT HEARTBEAT");
  });
  it("escapes untrusted metadata", () => {
    expect(
      render({
        ...run,
        supervision: {
          ...run.supervision!,
          failureClass: "<script>alert(1)</script>",
        },
      }),
    ).toContain("&lt;script&gt;");
  });
  it("sends exact revision and idempotency with admin control and bounded history queries", async () => {
    const body = {
      action: "PAUSE",
      revision: 3,
      commandId: "fixed-command",
      reason: "Reviewed by operator",
    };
    await salesAgentClient.control("workload", body);
    expect(mocks.api).toHaveBeenCalledWith(
      "/sales/success/agent-runs/workload/control",
      { method: "POST", body: JSON.stringify(body) },
    );
    await salesAgentClient.workloadHistory("workload", 2);
    expect(mocks.api).toHaveBeenCalledWith(
      "/sales/success/agent-runs/workload/history?page=2",
    );
    await salesAgentClient.list(1, true, "ESCALATED");
    expect(mocks.api).toHaveBeenCalledWith(
      "/sales/success/agent-runs?page=1&supervised=true&status=ESCALATED",
    );
  });
});

export type Agent = {
  id: string; name: string; type: string; description: string; systemPrompt: string;
  provider: string; model: string; temperature: number; status: "ACTIVE" | "PAUSED";
  demo?: boolean;
  tools?: string[];
  createdAt: string; updatedAt: string; executions?: Execution[];
  _count?: { executions: number };
};

export type ToolInfo = { name: string; description: string };

/** One tool call made by the agent during a run. */
export type ToolStep = {
  tool: string; input: Record<string, unknown>; output?: unknown; error?: string;
  latencyMs: number; round: number;
};

/** PASS / WARN / FAIL grade of the answer; UNSCORED for runs recorded before grading existed. */
export type Quality = "PASS" | "WARN" | "FAIL" | "UNSCORED";

export type EvaluationCheck = { name: string; passed: boolean; severity: "fail" | "warn"; detail: string };

export type Evaluation = {
  quality: Quality; score: number | null; checks: EvaluationCheck[];
  judge: { score: number; reason: string; model: string; provider: string; tokens: number; cost: number } | null;
  method: string; simulated: boolean; notes: string[];
};

export type Execution = {
  id: string; agentId: string;
  /** Whether the provider returned a response. Whether the answer was any good is `quality`. */
  status: "SUCCESS" | "FAILED";
  task: string;
  output: string | null; model: string; latency: number; tokens: number;
  cost: number; error: string | null; createdAt: string;
  // Fields below are absent on servers/rows from before evaluation, tools, and cost tracking.
  provider?: "openai" | "gemini" | "simulation" | "unknown";
  promptTokens?: number; completionTokens?: number;
  simulated?: boolean;
  quality?: Quality; score?: number | null;
  evaluation?: Evaluation | null;
  steps?: ToolStep[] | null;
  agent?: Pick<Agent, "name" | "type">;
};

export type Overview = {
  agents: number; activeAgents: number; executions: number; successRate: number;
  runtimeMode: "LIVE" | "SIMULATION";
  avgLatency: number; totalTokens: number; totalCost: number;
  qualityPassRate?: number | null; qualityCounts?: Record<string, number>;
  liveRuns?: number; liveCost?: number; simulatedRuns?: number; projectedCost?: number;
  toolCalls?: number;
  statuses: Record<string, number>; latestExecutions: Execution[];
  timeline: { time: string; latency: number; tokens: number; success: number; quality?: Quality }[];
  agentBreakdown: { agentId: string; name: string; runs: number; tokens: number; cost?: number }[];
};

"use client";

import { Icon } from "./icons";
import type { Execution } from "@/lib/types";

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-header"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

export function Empty({ title, text }: { title: string; text: string }) { return <div className="empty"><div className="empty-icon"><Icon name="pulse" /></div><h3>{title}</h3><p>{text}</p></div>; }

export function Loading() { return <div className="loading"><span/><span/><span/></div>; }

export function ErrorBanner({ message }: { message: string }) { return <div className="error-banner">{message}</div>; }

export function Status({ value }: { value: string }) { return <span className={`status ${value.toLowerCase()}`}><i />{value}</span>; }

const QUALITY_LABEL: Record<string, string> = { PASS: "Pass", WARN: "Review", FAIL: "Fail", UNSCORED: "Unscored" };

/** Grade of the answer itself — separate from Status, which only says the provider replied. */
export function QualityBadge({ execution }: { execution: Pick<Execution, "quality" | "score" | "simulated"> }) {
  const quality = execution.quality ?? "UNSCORED";
  const title = execution.simulated ? "Simulated run: rule checks only, the answer is not graded for correctness" : undefined;
  return (
    <span className={`quality ${quality.toLowerCase()}`} title={title}>
      {QUALITY_LABEL[quality] ?? quality}
      {execution.score != null && quality !== "UNSCORED" && <small>{execution.score}</small>}
    </span>
  );
}

export function formatCost(cost: number) {
  if (!cost) return "$0";
  if (cost < 0.0001) return "<$0.0001";
  return cost >= 1 ? `$${cost.toFixed(2)}` : `$${cost.toFixed(4)}`;
}

/** One-line summary of a run: model, latency, tokens, cost, tools, status and quality. */
export function RunMeta({ execution }: { execution: Execution }) {
  const toolCalls = execution.steps?.length ?? 0;
  return (
    <div className="qt-meta">
      <span><strong>{execution.model}</strong>{execution.simulated && <em className="sim-tag">simulated</em>}</span>
      <span><strong>{execution.latency.toLocaleString()} ms</strong></span>
      <span><strong>{execution.tokens}</strong> tokens</span>
      <span title={execution.simulated ? "Projected cost if run live — nothing was spent" : "Estimated from provider token usage"}>
        <strong>{formatCost(execution.cost)}</strong>{execution.simulated ? " projected" : ""}
      </span>
      {toolCalls > 0 && <span><strong>{toolCalls}</strong> tool call{toolCalls === 1 ? "" : "s"}</span>}
      <Status value={execution.status} />
      <QualityBadge execution={execution} />
    </div>
  );
}

/** Evaluation checks, judge verdict, and tool-call trace for one run. */
export function RunInsights({ execution }: { execution: Execution }) {
  const evaluation = execution.evaluation;
  const steps = execution.steps ?? [];
  return (
    <>
      {evaluation && (
        <section>
          <span className="field-label">Quality evaluation · {evaluation.method === "rules+judge" ? "rule checks + LLM judge" : "rule checks"}</span>
          <div className="eval-box">
            {evaluation.judge && (
              <p className="eval-judge"><strong>Judge {evaluation.judge.score}/5</strong> · {evaluation.judge.reason || "No reason given."} <small>({evaluation.judge.model})</small></p>
            )}
            <ul className="eval-checks">
              {evaluation.checks.map((check) => (
                <li key={check.name} className={check.passed ? "ok" : check.severity}>
                  <i>{check.passed ? "✓" : check.severity === "fail" ? "✕" : "!"}</i>
                  <span><strong>{check.name.replace(/_/g, " ")}</strong> — {check.detail}</span>
                </li>
              ))}
            </ul>
            {evaluation.notes.map((note) => <p key={note} className="eval-note">{note}</p>)}
          </div>
        </section>
      )}
      {steps.length > 0 && (
        <section>
          <span className="field-label">Tool calls · {steps.length}</span>
          <ol className="tool-trace">
            {steps.map((step, i) => (
              <li key={i} className={step.error ? "error" : ""}>
                <div><code>{step.tool}</code><small>round {step.round} · {step.latencyMs} ms</small></div>
                <pre>{JSON.stringify(step.input)}</pre>
                <pre>→ {step.error ? `error: ${step.error}` : JSON.stringify(step.output)}</pre>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

export function ExecutionTable({ rows, onSelect }: { rows: Execution[]; onSelect?: (row: Execution) => void }) {
  return <div className="table-wrap"><table><thead><tr><th>Agent</th><th>Task</th><th>Status</th><th>Quality</th><th>Model</th><th>Latency</th><th>Cost</th><th>Created</th></tr></thead><tbody>{rows.map(row => <tr key={row.id} onClick={() => onSelect?.(row)} className={onSelect ? "clickable" : ""}><td><strong>{row.agent?.name ?? "Unknown"}</strong></td><td className="task-cell">{row.task}</td><td><Status value={row.status}/></td><td><QualityBadge execution={row}/></td><td><code>{row.model}</code>{row.simulated && <em className="sim-tag">sim</em>}</td><td>{row.latency.toLocaleString()} ms</td><td>{row.simulated ? "—" : formatCost(row.cost)}</td><td>{new Date(row.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div>;
}

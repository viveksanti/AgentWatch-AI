import { Injectable } from '@nestjs/common';
import type { AgentConfig, AiResult, JudgeResult } from '../ai/ai.service';
import { AiService } from '../ai/ai.service';

/**
 * Grades whether a run actually did its job, separately from whether the provider replied.
 *
 *   status  (SUCCESS / FAILED)  — did the provider return a response at all
 *   quality (PASS / WARN / FAIL) — is that response usable
 *
 * Quality combines deterministic checks (always run, free) with an optional LLM judge
 * (live mode only; disable with AI_JUDGE=false).
 */
export type Quality = 'PASS' | 'WARN' | 'FAIL' | 'UNSCORED';

export type Check = { name: string; passed: boolean; severity: 'fail' | 'warn'; detail: string };

export type Evaluation = {
  quality: Quality;
  /** 0–100. From the judge when available, otherwise the share of checks passed. */
  score: number | null;
  checks: Check[];
  judge: JudgeResult | null;
  /** "rules" or "rules+judge" */
  method: string;
  simulated: boolean;
  notes: string[];
};

export type EvaluateInput = {
  agent: AgentConfig;
  /** The task as the model saw it (including any attached document). */
  task: string;
  result: AiResult;
  expectedKeywords?: string[];
};

const REFUSAL = /^\s*(?:i['’]m sorry,?\s+(?:but\s+)?)?(?:i\s+(?:can(?:no|['’])t|am\s+(?:unable|not\s+able)|won['’]t)\s+(?:help|assist|comply|provide|do\s+that|fulfil)|as\s+an\s+ai(?:\s+language\s+model)?,?\s+i\s+(?:can(?:no|['’])t|am\s+unable))/i;
const TRUNCATED_REASONS = new Set(['length', 'max_tokens', 'MAX_TOKENS']);
const BLOCKED_REASONS = new Set(['content_filter', 'SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII']);
const MIN_SUBSTANTIVE_CHARS = 40;

@Injectable()
export class EvaluationService {
  constructor(private ai: AiService) {}

  async evaluate(input: EvaluateInput): Promise<Evaluation> {
    const checks = this.ruleChecks(input);
    const notes: string[] = [];
    let judge: JudgeResult | null = null;

    const hardFailure = checks.some((c) => !c.passed && c.severity === 'fail');
    if (input.result.simulated) {
      notes.push('Simulated run: only rule checks applied; the answer is canned, not graded for correctness.');
    } else if (process.env.AI_JUDGE === 'false') {
      notes.push('LLM judge disabled (AI_JUDGE=false).');
    } else if (hardFailure) {
      notes.push('LLM judge skipped because a rule check already failed.');
    } else {
      judge = await this.ai.judge(input.agent, input.task, input.result.output);
      if (!judge) notes.push('LLM judge unavailable for this run; graded on rule checks only.');
    }

    return { ...this.verdict(checks, judge), checks, judge, method: judge ? 'rules+judge' : 'rules', simulated: input.result.simulated, notes };
  }

  /** Evaluation for a run whose provider call threw. */
  failed(message: string): Evaluation {
    return {
      quality: 'FAIL',
      score: 0,
      checks: [{ name: 'provider_completed', passed: false, severity: 'fail', detail: message.slice(0, 300) }],
      judge: null,
      method: 'rules',
      simulated: false,
      notes: [],
    };
  }

  ruleChecks({ result, expectedKeywords }: EvaluateInput): Check[] {
    const output = result.output ?? '';
    const trimmed = output.trim();
    const checks: Check[] = [];

    checks.push({ name: 'has_output', passed: trimmed.length > 0, severity: 'fail', detail: trimmed.length ? `${trimmed.length} characters returned` : 'The model returned an empty response' });

    const blocked = result.finishReason ? BLOCKED_REASONS.has(result.finishReason) : false;
    checks.push({ name: 'not_blocked', passed: !blocked, severity: 'fail', detail: blocked ? `Provider stopped the response (${result.finishReason})` : 'Not blocked by a safety filter' });

    const refused = REFUSAL.test(trimmed);
    checks.push({ name: 'not_refusal', passed: !refused, severity: 'fail', detail: refused ? 'The response opens with a refusal' : 'No refusal detected' });

    const truncated = result.finishReason ? TRUNCATED_REASONS.has(result.finishReason) : false;
    checks.push({ name: 'complete', passed: !truncated, severity: 'warn', detail: truncated ? 'The response hit the token limit and was cut off' : 'Response finished normally' });

    checks.push({ name: 'substantive', passed: trimmed.length >= MIN_SUBSTANTIVE_CHARS, severity: 'warn', detail: trimmed.length >= MIN_SUBSTANTIVE_CHARS ? 'Response has substantive length' : `Response is very short (${trimmed.length} characters)` });

    if (result.steps.length) {
      const failed = result.steps.filter((s) => s.error);
      checks.push({ name: 'tools_succeeded', passed: failed.length === 0, severity: 'warn', detail: failed.length ? `${failed.length} of ${result.steps.length} tool calls failed: ${failed.map((s) => `${s.tool} (${s.error})`).join('; ')}`.slice(0, 300) : `${result.steps.length} tool calls succeeded` });
    }

    const keywords = (expectedKeywords ?? []).map((k) => k.trim()).filter(Boolean);
    if (keywords.length) {
      const lower = output.toLowerCase();
      const missing = keywords.filter((k) => !lower.includes(k.toLowerCase()));
      checks.push({ name: 'expected_keywords', passed: missing.length === 0, severity: 'fail', detail: missing.length ? `Missing: ${missing.join(', ')}` : `Found: ${keywords.join(', ')}` });
    }

    return checks;
  }

  verdict(checks: Check[], judge: JudgeResult | null): { quality: Quality; score: number | null } {
    const failed = checks.filter((c) => !c.passed);
    const ruleScore = checks.length ? Math.round(((checks.length - failed.length) / checks.length) * 100) : null;

    if (failed.some((c) => c.severity === 'fail')) return { quality: 'FAIL', score: judge ? Math.min(ruleScore ?? 0, judge.score * 20) : ruleScore };
    if (judge) {
      const score = judge.score * 20;
      if (judge.score <= 2) return { quality: 'FAIL', score };
      if (judge.score === 3 || failed.length) return { quality: 'WARN', score };
      return { quality: 'PASS', score };
    }
    return { quality: failed.length ? 'WARN' : 'PASS', score: ruleScore };
  }
}

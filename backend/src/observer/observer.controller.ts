import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service';

@SkipThrottle()
@Controller('observer')
export class ObserverController {
  constructor(private prisma: PrismaService) {}

  @Get('overview')
  async overview() {
    const [agents, activeAgents, executions, grouped, qualityGrouped, recent, latestExecutions, perAgent, spend] = await Promise.all([
      this.prisma.agent.count(),
      this.prisma.agent.count({ where: { status: 'ACTIVE' } }),
      this.prisma.execution.count(),
      this.prisma.execution.groupBy({ by: ['status'], _count: true }),
      this.prisma.execution.groupBy({ by: ['quality'], _count: true }),
      this.prisma.execution.findMany({ take: 100, orderBy: { createdAt: 'desc' }, select: { latency: true, tokens: true, cost: true, status: true, quality: true, simulated: true, steps: true, createdAt: true } }),
      this.prisma.execution.findMany({ take: 6, orderBy: { createdAt: 'desc' }, include: { agent: { select: { name: true, type: true } } } }),
      this.prisma.execution.groupBy({ by: ['agentId'], _count: { id: true }, _sum: { tokens: true, cost: true } }),
      this.prisma.execution.groupBy({ by: ['simulated'], _count: true, _sum: { cost: true } }),
    ]);
    const successes = grouped.find((x) => x.status === 'SUCCESS')?._count ?? 0;

    // Quality is only meaningful for graded runs; older rows from before grading are UNSCORED.
    const qualityCounts = Object.fromEntries(qualityGrouped.map((item) => [item.quality, item._count])) as Record<string, number>;
    const graded = (qualityCounts.PASS ?? 0) + (qualityCounts.WARN ?? 0) + (qualityCounts.FAIL ?? 0);
    const liveSpend = spend.find((x) => !x.simulated);
    const simulatedSpend = spend.find((x) => x.simulated);

    // per-agent breakdown: attach agent name
    const agentIds = [...new Set(perAgent.map((r) => r.agentId))];
    const agentNames = await this.prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } });
    const nameMap = Object.fromEntries(agentNames.map((a) => [a.id, a.name]));
    const agentBreakdown = perAgent.map((r) => ({
      agentId: r.agentId,
      name: nameMap[r.agentId] ?? 'Unknown',
      runs: r._count.id,
      tokens: r._sum.tokens ?? 0,
      cost: r._sum.cost ?? 0,
    })).sort((a, b) => b.runs - a.runs);

    return {
      agents, activeAgents, executions,
      // Share of runs where the provider returned a response (kept for compatibility).
      successRate: executions ? Math.round((successes / executions) * 1000) / 10 : 100,
      // Share of graded runs whose answer passed quality checks.
      qualityPassRate: graded ? Math.round(((qualityCounts.PASS ?? 0) / graded) * 1000) / 10 : null,
      qualityCounts,
      runtimeMode: (process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY) && process.env.AI_SIMULATION !== 'true' ? 'LIVE' : 'SIMULATION',
      avgLatency: recent.length ? Math.round(recent.reduce((s, x) => s + x.latency, 0) / recent.length) : 0,
      totalTokens: recent.reduce((s, x) => s + x.tokens, 0),
      // Real spend on live runs in the last 100 executions (simulated runs cost nothing).
      totalCost: recent.reduce((s, x) => s + (x.simulated ? 0 : x.cost), 0),
      liveRuns: liveSpend?._count ?? 0,
      liveCost: liveSpend?._sum.cost ?? 0,
      simulatedRuns: simulatedSpend?._count ?? 0,
      // What the simulated runs would have cost on their configured models.
      projectedCost: simulatedSpend?._sum.cost ?? 0,
      toolCalls: recent.reduce((s, x) => s + (Array.isArray(x.steps) ? x.steps.length : 0), 0),
      timeline: [...recent].reverse().map((x) => ({ time: x.createdAt, latency: x.latency, tokens: x.tokens, success: x.status === 'SUCCESS' ? 1 : 0, quality: x.quality })),
      statuses: Object.fromEntries(grouped.map((item) => [item.status, item._count])),
      latestExecutions,
      agentBreakdown,
    };
  }
}

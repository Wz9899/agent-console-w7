import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq, inArray } from 'drizzle-orm';
import {
  activityTable,
  agentTable,
  domainConfigTable,
  issueTable,
  memberTable,
} from '@server/database/schema';
import {
  AGENT_STATUS_LABELS,
  type CandidateItem,
  type CandidateResponse,
  type RouteScore,
  type RouteWeights,
} from '@shared/api.interface';
import { SettingsService } from './settings.service';
import { mapAgent } from './console.mapper';
import { ACTIVE_ISSUE_STATUSES, AGENT_CAPACITY } from './console.constants';
import { asStringArray, clamp, round2 } from './console.util';
import type { AgentRow, DomainRow, MemberRow } from './console.mapper';

interface ScoringContext {
  domain: DomainRow;
  engine: Awaited<ReturnType<SettingsService['getEngine']>>;
  agents: AgentRow[];
  members: MemberRow[];
  memberLoad: Map<string, number>;
  agentLoad: Map<string, number>;
  agentHistory: Map<string, { done: number; rework: number }>;
}

export function weightedTotal(
  capability: number,
  success: number,
  capacity: number,
  weights: RouteWeights,
): number {
  const sum = weights.capability + weights.success + weights.capacity;
  if (sum <= 0) return 0;
  return round2(
    (capability * weights.capability + success * weights.success + capacity * weights.capacity) /
      sum,
  );
}

@Injectable()
export class RouteService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settings: SettingsService,
  ) {}

  async getDomainRow(domainKey: string): Promise<DomainRow> {
    const rows = await this.db
      .select()
      .from(domainConfigTable)
      .where(eq(domainConfigTable.key, domainKey))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException(`域 ${domainKey} 不存在`);
    }
    return rows[0];
  }

  private async buildContext(domainKey: string): Promise<ScoringContext> {
    const domain = await this.getDomainRow(domainKey);
    const engine = await this.settings.getEngine();
    const agents = await this.db.select().from(agentTable);
    const members = await this.db.select().from(memberTable);
    const activeIssues = await this.db
      .select({
        id: issueTable.id,
        assigneeMemberId: issueTable.assigneeMemberId,
        assigneeAgentId: issueTable.assigneeAgentId,
      })
      .from(issueTable)
      .where(inArray(issueTable.status, [...ACTIVE_ISSUE_STATUSES]));

    const memberLoad = new Map<string, number>();
    const agentLoad = new Map<string, number>();
    for (const row of activeIssues) {
      if (row.assigneeMemberId) {
        memberLoad.set(row.assigneeMemberId, (memberLoad.get(row.assigneeMemberId) ?? 0) + 1);
      }
      if (row.assigneeAgentId) {
        agentLoad.set(row.assigneeAgentId, (agentLoad.get(row.assigneeAgentId) ?? 0) + 1);
      }
    }

    const reworkActs = await this.db
      .select({ issueId: activityTable.issueId })
      .from(activityTable)
      .where(eq(activityTable.action, 'chain_rework'));
    const reworkIssueIds = reworkActs
      .map((a) => a.issueId)
      .filter((id): id is string => !!id);
    const doneIssues = await this.db
      .select({ id: issueTable.id, assigneeAgentId: issueTable.assigneeAgentId })
      .from(issueTable)
      .where(eq(issueTable.status, 'done'));
    const issueAgent = new Map<string, string | null>();
    for (const row of doneIssues) issueAgent.set(row.id, row.assigneeAgentId);
    if (reworkIssueIds.length > 0) {
      const reworkRows = await this.db
        .select({ id: issueTable.id, assigneeAgentId: issueTable.assigneeAgentId })
        .from(issueTable)
        .where(inArray(issueTable.id, reworkIssueIds));
      for (const row of reworkRows) issueAgent.set(row.id, row.assigneeAgentId);
    }
    const agentHistory = new Map<string, { done: number; rework: number }>();
    for (const row of doneIssues) {
      if (!row.assigneeAgentId) continue;
      const h = agentHistory.get(row.assigneeAgentId) ?? { done: 0, rework: 0 };
      h.done += 1;
      agentHistory.set(row.assigneeAgentId, h);
    }
    for (const id of reworkIssueIds) {
      const agentId = issueAgent.get(id);
      if (!agentId) continue;
      const h = agentHistory.get(agentId) ?? { done: 0, rework: 0 };
      h.rework += 1;
      agentHistory.set(agentId, h);
    }
    return { domain, engine, agents, members, memberLoad, agentLoad, agentHistory };
  }

  private computeCandidates(ctx: ScoringContext, includeAllAgents = false): CandidateItem[] {
    const { domain, engine } = ctx;
    const approveAction = `approve:${domain.key}`;
    const weights = engine.routeWeights;
    const threshold = engine.admissionThreshold;
    const candidates: CandidateItem[] = [];

    const deciderPool = ctx.members.filter((m) => asStringArray(m.authorizedActions).includes(approveAction));
    const pickDecider = (): MemberRow | null => {
      if (deciderPool.length === 0) return null;
      const covering = deciderPool.filter((m) => asStringArray(m.domains).includes(domain.key));
      const pool = covering.length > 0 ? covering : deciderPool;
      const sorted = [...pool].sort((a, b) => {
        const loadA = ctx.memberLoad.get(a.id) ?? 0;
        const loadB = ctx.memberLoad.get(b.id) ?? 0;
        if (loadA !== loadB) return loadA - loadB;
        const capA = a.cases > 0 ? a.success / a.cases : 0;
        const capB = b.cases > 0 ? b.success / b.cases : 0;
        return capB - capA;
      });
      return sorted[0];
    };
    const decider = pickDecider();
    const deciderInfo = decider
      ? { memberId: decider.id, name: decider.name, action: approveAction }
      : null;

    for (const agent of ctx.agents) {
      const domains = asStringArray(agent.domains);
      const coversDomain: boolean = domains.includes(domain.key);
      if (!coversDomain && !includeAllAgents) continue;
      if (!coversDomain && agent.status !== 'listed') continue;
      const crossDomain: boolean = !coversDomain;
      const active = ctx.agentLoad.get(agent.id) ?? 0;
      const computed = mapAgent(agent);
      const agentTags = asStringArray(agent.tags);
      const verifiedDirect = agentTags.includes('三验通过');
      const unverified = agentTags.includes('未验证');
      const capability = clamp(computed.admissionScore ?? 0);
      const hist = ctx.agentHistory.get(agent.id) ?? { done: 0, rework: 0 };
      const totalHist = hist.done + hist.rework;
      const success =
        totalHist > 0
          ? round2((hist.done / totalHist) * 100)
          : round2(Math.min(90, 55 + (agent.assertions ?? 0) * 0.9));
      const capacityRaw = round2(clamp(100 - (active / AGENT_CAPACITY) * 100));
      const total = weightedTotal(capability, success, capacityRaw, weights);
      const blockers: string[] = [];
      if (unverified) blockers.push('未通过三验（仅登记未验证，不可派活）');
      if (computed.hardGate) blockers.push(`硬闸未过：${computed.hardGate}`);
      if (agent.status !== 'listed') {
        blockers.push(`未上架（${AGENT_STATUS_LABELS[agent.status as keyof typeof AGENT_STATUS_LABELS] ?? agent.status}）`);
      }
      if (!verifiedDirect && (computed.admissionScore === null || computed.admissionScore < threshold)) {
        blockers.push(`准入分 ${computed.admissionScore ?? '—'} 低于阈值 ${threshold}`);
      }
      let action: CandidateItem['recommendedAction'] = 'none';
      let requiresDecider = false;
      if (blockers.length === 0) {
        if (domain.highRisk) {
          if (deciderInfo) {
            action = 'hybrid';
            requiresDecider = true;
          } else {
            blockers.push(`高风险环节需具备 ${approveAction} 权限的成员拍板`);
          }
        } else {
          action = 'direct';
        }
      }
      const score: RouteScore = {
        total,
        capability,
        success,
        capacity: capacityRaw,
        reason: `能力 ${capability}×${weights.capability}% + 成功率 ${success}×${weights.success}% + 余量 ${capacityRaw}×${weights.capacity}% = ${total}${blockers.length > 0 ? `；${blockers.join('；')}` : '；已上架、达到准入阈值'}${requiresDecider && deciderInfo ? `；转人机协同，由 ${deciderInfo.name} 拍板` : ''}${crossDomain ? '；跨域指派（该 agent 未声明覆盖此域）' : ''}`,
      };
      candidates.push({
        kind: 'agent',
        id: agent.id,
        name: agent.name,
        domains,
        subtitle: `${crossDomain ? '跨域 · ' : ''}智能体 · 准入分 ${computed.admissionScore ?? '—'} · ${AGENT_STATUS_LABELS[agent.status as keyof typeof AGENT_STATUS_LABELS] ?? agent.status} · 在跑 ${active}/${AGENT_CAPACITY}`,
        score,
        eligible: action === 'direct',
        blockers,
        recommendedAction: action,
        hybridDecider: action === 'hybrid' ? deciderInfo : null,
        crossDomain,
        meta: {
          admissionScore: computed.admissionScore,
          status: agent.status as CandidateItem['meta']['status'],
          successRate: success,
          load: active,
          capacity: AGENT_CAPACITY,
        },
      });
    }

    for (const member of ctx.members) {
      const domains = asStringArray(member.domains);
      if (!domains.includes(domain.key)) continue;
      const active = ctx.memberLoad.get(member.id) ?? 0;
      const capability = round2(clamp(40 + member.cases * 2.5));
      const success = round2(member.cases > 0 ? (member.success / member.cases) * 100 : 60);
      const capacityRaw = round2(clamp(member.capacity > 0 ? ((member.capacity - active) / member.capacity) * 100 : 0));
      const total = weightedTotal(capability, success, capacityRaw, weights);
      const authorized = asStringArray(member.authorizedActions);
      const hasPermission = authorized.includes(approveAction);
      const blockers: string[] = [];
      if (active >= member.capacity) blockers.push(`负荷已满（${active}/${member.capacity}）`);
      const baseOk = blockers.length === 0;
      let action: CandidateItem['recommendedAction'] = 'none';
      let requiresDecider = false;
      if (baseOk) {
        if (domain.highRisk && !hasPermission) {
          if (deciderInfo) {
            action = 'hybrid';
            requiresDecider = true;
          } else {
            blockers.push(`高风险环节需具备 ${approveAction} 权限的成员拍板`);
          }
        } else {
          action = 'direct';
        }
      }
      const score: RouteScore = {
        total,
        capability,
        success,
        capacity: capacityRaw,
        reason: `能力 ${capability}×${weights.capability}% + 成功率 ${success}×${weights.success}% + 余量 ${capacityRaw}×${weights.capacity}% = ${total}${blockers.length > 0 ? `；${blockers.join('；')}` : '；可承接'}${requiresDecider && deciderInfo ? `；缺少 ${approveAction} 授权，转人机协同，由 ${deciderInfo.name} 拍板` : ''}`,
      };
      candidates.push({
        kind: 'human',
        id: member.id,
        name: member.name,
        domains,
        subtitle: `${member.title || member.role} · 成功率 ${success}% · 负荷 ${active}/${member.capacity}`,
        score,
        eligible: action === 'direct',
        blockers,
        recommendedAction: action,
        hybridDecider: action === 'hybrid' ? deciderInfo : null,
        meta: {
          successRate: success,
          load: active,
          capacity: member.capacity,
          authorizedActions: authorized,
        },
      });
    }

    candidates.sort((a, b) => {
      if (b.score.total !== a.score.total) return b.score.total - a.score.total;
      if (a.kind !== b.kind) return a.kind === 'agent' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    return candidates;
  }

  async getCandidates(domainKey: string, includeAllAgents = false): Promise<CandidateResponse> {
    const ctx = await this.buildContext(domainKey);
    const candidates = this.computeCandidates(ctx, includeAllAgents);
    const topPick = candidates.find((c) => c.recommendedAction === 'direct') ?? null;
    const hybrid = candidates.find((c) => c.recommendedAction === 'hybrid') ?? null;
    const directAgents = candidates.filter((c) => c.kind === 'agent' && c.recommendedAction === 'direct').length;
    const directHumans = candidates.filter((c) => c.kind === 'human' && c.recommendedAction === 'direct').length;
    const approveAction = `approve:${ctx.domain.key}`;
    const parts = [
      `域「${ctx.domain.name}」${ctx.domain.highRisk ? `为高风险，需 ${approveAction} 授权拍板；` : ''}`,
      `可直接承接：上架 agent ${directAgents} 个、成员 ${directHumans} 人。`,
      `准入阈值 ${ctx.engine.admissionThreshold}，权重 能力 ${ctx.engine.routeWeights.capability} / 成功率 ${ctx.engine.routeWeights.success} / 余量 ${ctx.engine.routeWeights.capacity}。`,
    ];
    if (!topPick && hybrid) {
      parts.push(`无直接可承接候选，建议人机协同：由 ${hybrid.name} 执行、${hybrid.hybridDecider?.name ?? '—'} 拍板。`);
    }
    if (this.deciderMissing(candidates, ctx.domain.highRisk) && ctx.domain.highRisk) {
      parts.push(`缺少具备 ${approveAction} 权限的拍板人。`);
    }
    if (includeAllAgents) {
      parts.push('已显示全部已上架 agent，跨域候选会标注“未声明覆盖此域”。');
    }
    return {
      domainKey: ctx.domain.key,
      domainName: ctx.domain.name,
      highRisk: ctx.domain.highRisk,
      threshold: ctx.engine.admissionThreshold,
      weights: ctx.engine.routeWeights,
      candidates,
      topPick,
      hybrid,
      notice: parts.join(''),
    };
  }

  private deciderMissing(candidates: CandidateItem[], highRisk: boolean): boolean {
    if (!highRisk) return false;
    const hasDirect = candidates.some((c) => c.recommendedAction === 'direct');
    const hasHybrid = candidates.some((c) => c.recommendedAction === 'hybrid');
    return !hasDirect && !hasHybrid;
  }

  async getCandidateFor(
    domainKey: string,
    kind: 'agent' | 'human',
    id: string,
    includeAllAgents = false,
  ): Promise<CandidateItem | null> {
    const res = await this.getCandidates(domainKey, includeAllAgents);
    return res.candidates.find((c) => c.kind === kind && c.id === id) ?? null;
  }
}

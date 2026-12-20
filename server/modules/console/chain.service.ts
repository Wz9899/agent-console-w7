import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  activityTable,
  agentTable,
  automationTable,
  chainTable,
  domainConfigTable,
  issueTable,
  memberTable,
} from '@server/database/schema';
import type {
  ActivityInfo,
  ChainDetailResponse,
  ChainInfo,
  CreateChainRequest,
  CredentialRequirement,
  DomainInfo,
  EvidenceItem,
  IssueInfo,
  ParseResponse,
  ParseStage,
} from '@shared/api.interface';
import { ConsoleAuthService, type AuthContext, type ChainRow, type IssueRow } from './console-auth.service';
import { parseRequestText } from './chain-parser';
import { REWORK_CASCADE_PREFIX } from './console.constants';
import {
  mapActivity,
  mapDomain,
  mapIssueWithLookup,
  mapRequirements,
  type AgentRow,
  type LookupMaps,
  type MemberRow,
} from './console.mapper';
import { asStringArray, round2 } from './console.util';
import { SettingsService } from './settings.service';

type DbTransaction = Parameters<Parameters<PostgresJsDatabase['transaction']>[0]>[0];

@Injectable()
export class ChainService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
    private readonly settings: SettingsService,
  ) {}

  async listDomainInfos(includeInactive = false): Promise<DomainInfo[]> {
    const rows = await this.db.select().from(domainConfigTable).orderBy(domainConfigTable.sortOrder);
    const agents = await this.db.select({ domains: agentTable.domains }).from(agentTable);
    const members = await this.db.select({ id: memberTable.id, domains: memberTable.domains }).from(memberTable);
    const agentIds = await this.db.select({ id: agentTable.id, domains: agentTable.domains }).from(agentTable);
    return rows
      .filter((r) => includeInactive || r.isActive)
      .map((row) => {
        const boundAgentIds = agentIds
          .filter((a) => asStringArray(a.domains).includes(row.key))
          .map((a) => a.id);
        const boundMemberIds = members
          .filter((m) => asStringArray(m.domains).includes(row.key))
          .map((m) => m.id);
        return mapDomain(row, boundAgentIds, boundMemberIds);
      })
      .filter(() => agents.length >= 0);
  }

  private async loadLookups(): Promise<{
    maps: LookupMaps;
    domains: Map<string, { name: string; highRisk: boolean }>;
  }> {
    const domainRows = await this.db.select().from(domainConfigTable);
    const memberRows = await this.db.select().from(memberTable);
    const agentRows = await this.db.select().from(agentTable);
    const maps: LookupMaps = {
      domainName: new Map(domainRows.map((d) => [d.key, d.name])),
      domainCredentials: new Map<string, CredentialRequirement[]>(
        domainRows.map((d) => [d.key, mapRequirements(d.credentials)]),
      ),
      memberName: new Map(memberRows.map((m) => [m.id, m.name])),
      agentName: new Map(agentRows.map((a) => [a.id, a.name])),
    };
    const domains = new Map(domainRows.map((d) => [d.key, { name: d.name, highRisk: d.highRisk }]));
    return { maps, domains };
  }

  async parse(text: string): Promise<ParseResponse> {
    const content = (text ?? '').trim();
    if (!content) throw new BadRequestException('请输入一句话诉求');
    if (content.length > 1000) throw new BadRequestException('诉求内容不能超过 1000 字');
    const domains = await this.listDomainInfos();
    const stages = parseRequestText(content, domains);
    if (stages.length === 0) {
      throw new BadRequestException('未能拆出任何环节，请补充诉求描述');
    }
    return {
      stages,
      notice: '规则版拆解，未接模型：按各域关键词与标点切分，可在建单前调整每一环的标题、域与依赖。',
      source: 'rule',
    };
  }

  private nextChainCode(existing: string[]): string {
    let max = 0;
    for (const code of existing) {
      const m = /^CH-(\d+)$/.exec(code);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `CH-${String(max + 1).padStart(4, '0')}`;
  }

  async createChain(
    dto: CreateChainRequest,
    ctx: AuthContext,
    source?: string,
  ): Promise<ChainDetailResponse> {
    const title = (dto.title ?? '').trim();
    const stages = dto.stages ?? [];
    const clientRequestId = (dto.clientRequestId ?? '').trim().slice(0, 128);
    if (!title) throw new BadRequestException('诉求标题不能为空');
    if (stages.length === 0) throw new BadRequestException('至少需要一个环节');
    if (stages.length > 12) throw new BadRequestException('环节数不能超过 12 个');
    const domainRows = await this.db.select().from(domainConfigTable);
    const domainMap = new Map(domainRows.map((d) => [d.key, d]));
    const engine = await this.settings.getEngine();
    const now = new Date();
    stages.forEach((stage, idx) => {
      const domain = domainMap.get(stage.domainKey);
      if (!domain) throw new BadRequestException(`第 ${idx + 1} 环的域「${stage.domainKey}」不存在`);
      if (!domain.isActive) throw new BadRequestException(`第 ${idx + 1} 环的域「${domain.name}」已停用`);
      const dep = stage.dependsOnIndex;
      if (dep !== null && dep !== undefined) {
        if (!Number.isInteger(dep) || dep < 0 || dep >= idx) {
          throw new BadRequestException(`第 ${idx + 1} 环的依赖必须指向它之前的环节`);
        }
      }
    });

    if (clientRequestId) {
      const existing = await this.db
        .select({ chainId: activityTable.chainId })
        .from(activityTable)
        .where(
          and(
            eq(activityTable.action, 'chain_created'),
            sql`${activityTable.meta}->>'clientRequestId' = ${clientRequestId}`,
          ),
        )
        .limit(1);
      if (existing[0]?.chainId) {
        return this.getChainDetail(existing[0].chainId, ctx);
      }
    }

    const created: { chainId: string; code: string; created: boolean } = await this.db.transaction(
      async (tx: DbTransaction) => {
        if (clientRequestId) {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${clientRequestId})) IS NULL AS locked`,
          );
          const existing = await tx
            .select({ chainId: activityTable.chainId })
            .from(activityTable)
            .where(
              and(
                eq(activityTable.action, 'chain_created'),
                sql`${activityTable.meta}->>'clientRequestId' = ${clientRequestId}`,
              ),
            )
            .limit(1);
          if (existing[0]?.chainId) {
            const existingChain = await tx
              .select({ code: chainTable.code })
              .from(chainTable)
              .where(eq(chainTable.id, existing[0].chainId))
              .limit(1);
            return {
              chainId: existing[0].chainId,
              code: existingChain[0]?.code ?? '',
              created: false,
            };
          }
        }

        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext('chain_code')) IS NULL AS locked`,
        );
        const existingCodes = await tx.select({ code: chainTable.code }).from(chainTable);
        const code = this.nextChainCode(existingCodes.map((c) => c.code));
        const insertedChains = await tx
          .insert(chainTable)
          .values({
            code,
            title: title.slice(0, 300),
            description: (dto.description ?? '').slice(0, 2000),
            requesterId: ctx.member.id,
            requesterUserId: ctx.member.userId,
            status: 'active',
            source: source ?? dto.source ?? 'manual',
            conclusion: '',
            evidence: [],
          })
          .returning();
        const chain = insertedChains[0];
        const insertedIds: string[] = [];
        let maxSla: Date | null = null;
        for (let i = 0; i < stages.length; i += 1) {
          const stage = stages[i];
          const domain = domainMap.get(stage.domainKey)!;
          const dependsOn: string[] = [];
          if (stage.dependsOnIndex !== null && stage.dependsOnIndex !== undefined) {
            dependsOn.push(insertedIds[stage.dependsOnIndex]);
          }
          const slaHours = domain.slaHours > 0
            ? domain.slaHours
            : domain.highRisk
              ? engine.slaHours.highRisk
              : engine.slaHours.default;
          const slaDueAt = new Date(now.getTime() + slaHours * 3600000);
          if (!maxSla || slaDueAt > maxSla) maxSla = slaDueAt;
          const blocked = dependsOn.length > 0;
          const seq = i + 1;
          const inserted = await tx
            .insert(issueTable)
            .values({
              chainId: chain.id,
              seq,
              code: `${code}-L${seq}`,
              title: (stage.title ?? '').trim().slice(0, 300) || domain.name,
              description: (stage.description ?? '').slice(0, 2000),
              domainKey: domain.key,
              status: blocked ? 'blocked' : 'pending',
              requiresApproval: domain.highRisk,
              approvalLevel: 0,
              blocked,
              dependsOn,
              credentials: [],
              credentialsRequired: [],
              slaDueAt,
            })
            .returning();
          insertedIds.push(inserted[0].id);
        }
        await tx
          .update(chainTable)
          .set({ slaDueAt: maxSla, updatedAt: new Date() })
          .where(eq(chainTable.id, chain.id));
        await tx.insert(activityTable).values({
          chainId: chain.id,
          issueId: null,
          actorType: 'human',
          actorName: ctx.member.name,
          action: 'chain_created',
          detail: `创建任务链 ${code}：拆解为 ${stages.length} 个环节（${stages.map((s) => domainMap.get(s.domainKey)?.name ?? s.domainKey).join(' → ')}）${source === 'chat' ? '，来源：聊天' : ''}；规则版拆解，未接模型`,
          mentions: [],
          meta: clientRequestId ? { clientRequestId } : {},
        });
        return { chainId: chain.id, code, created: true };
      },
    );
    if (created.created) {
      await this.bumpAutomation(
        'new_request_chain',
        `新诉求 ${created.code} 自动拆解建链（${stages.length} 环）`,
        created.chainId,
      );
    }
    return this.getChainDetail(created.chainId, ctx);
  }

  private async log(
    actorName: string,
    action: string,
    chainId: string | null,
    issueId: string | null,
    detail: string,
    mentions: string[] = [],
    actorType: 'human' | 'agent' | 'system' = 'human',
    meta: Record<string, unknown> = {},
  ): Promise<void> {
    await this.db.insert(activityTable).values({
      chainId,
      issueId,
      actorType,
      actorName,
      action,
      detail,
      mentions,
      meta,
    });
  }

  async bumpAutomation(key: string, detail: string, chainId?: string): Promise<void> {
    const autos = await this.db
      .select()
      .from(automationTable)
      .where(eq(automationTable.key, key))
      .limit(1);
    if (autos.length === 0) return;
    const auto = autos[0];
    if (!auto.enabled) return;
    await this.db
      .update(automationTable)
      .set({ runCount: auto.runCount + 1, lastRunAt: new Date(), updatedAt: new Date() })
      .where(eq(automationTable.key, key));
    await this.log('系统', 'automation_run', chainId ?? null, null, `[${auto.name}] ${detail}`, [], 'system', { automationKey: key });
  }

  private async buildChains(rows: ChainRow[], ctx: AuthContext): Promise<ChainInfo[]> {
    if (rows.length === 0) return [];
    const { maps } = await this.loadLookups();
    const ids = rows.map((r) => r.id);
    const issueRows = await this.db
      .select()
      .from(issueTable)
      .where(inArray(issueTable.chainId, ids))
      .orderBy(issueTable.seq);
    const issuesByChain = new Map<string, IssueRow[]>();
    for (const issue of issueRows) {
      const list = issuesByChain.get(issue.chainId) ?? [];
      list.push(issue);
      issuesByChain.set(issue.chainId, list);
    }
    const result: ChainInfo[] = [];
    for (const chain of rows) {
      const issues = issuesByChain.get(chain.id) ?? [];
      if (!this.auth.canViewChain(chain, issues, ctx.member)) continue;
      const mapped = issues.map((row) => mapIssueWithLookup(row, chain, maps));
      result.push(this.toChainInfo(chain, mapped, ctx.member.id, maps));
    }
    return result;
  }

  private toChainInfo(
    chain: ChainRow,
    issues: IssueInfo[],
    currentMemberId: string,
    maps: LookupMaps,
  ): ChainInfo {
    const done = issues.filter((i) => i.status === 'done').length;
    const sla = chain.slaDueAt ? new Date(chain.slaDueAt) : null;
    const overdue =
      !!sla &&
      chain.status !== 'closed' &&
      chain.status !== 'cancelled' &&
      sla.getTime() < Date.now();
    const requesterName =
      chain.requesterId === currentMemberId
        ? maps.memberName.get(chain.requesterId ?? '') ?? '我'
        : maps.memberName.get(chain.requesterId ?? '') ?? '提单人';
    return {
      id: chain.id,
      code: chain.code,
      title: chain.title,
      description: chain.description ?? '',
      requesterId: chain.requesterId,
      requesterName,
      status:
        chain.status === 'delivered' || chain.status === 'closed' || chain.status === 'cancelled'
          ? chain.status
          : 'active',
      source: chain.source,
      slaDueAt: chain.slaDueAt ? new Date(chain.slaDueAt).toISOString() : null,
      deliveredAt: chain.deliveredAt ? new Date(chain.deliveredAt).toISOString() : null,
      acceptedAt: chain.acceptedAt ? new Date(chain.acceptedAt).toISOString() : null,
      closedAt: chain.closedAt ? new Date(chain.closedAt).toISOString() : null,
      conclusion: chain.conclusion ?? '',
      evidence: Array.isArray(chain.evidence)
        ? (chain.evidence as EvidenceItem[]).map((e) => ({
            name: e?.name ?? '',
            url: e?.url ?? '',
            note: e?.note ?? '',
          }))
        : [],
      createdAt: new Date(chain.createdAt).toISOString(),
      issues,
      progress: { done, total: issues.length },
      overdue,
    };
  }

  async listChains(ctx: AuthContext, limit = 200): Promise<ChainInfo[]> {
    const rows = await this.db
      .select()
      .from(chainTable)
      .orderBy(desc(chainTable.createdAt))
      .limit(limit);
    return this.buildChains(rows, ctx);
  }

  async getChainRow(chainId: string): Promise<{ chain: ChainRow; issues: IssueRow[] }> {
    const rows = await this.db.select().from(chainTable).where(eq(chainTable.id, chainId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('任务链不存在');
    const issues = await this.db
      .select()
      .from(issueTable)
      .where(eq(issueTable.chainId, chainId))
      .orderBy(issueTable.seq);
    return { chain: rows[0], issues };
  }

  async getChainDetail(chainId: string, ctx: AuthContext): Promise<ChainDetailResponse> {
    const { chain, issues } = await this.getChainRow(chainId);
    if (!this.auth.canViewChain(chain, issues, ctx.member)) {
      throw new ForbiddenException('无权查看该任务链');
    }
    const { maps } = await this.loadLookups();
    const mapped = issues.map((row) => mapIssueWithLookup(row, chain, maps));
    const info = this.toChainInfo(chain, mapped, ctx.member.id, maps);
    const activityRows = await this.db
      .select()
      .from(activityTable)
      .where(eq(activityTable.chainId, chainId))
      .orderBy(desc(activityTable.createdAt))
      .limit(80);
    const activities: ActivityInfo[] = activityRows.map(mapActivity);
    return { chain: info, activities, permissions: ctx.permissions };
  }

  async acceptChain(chainId: string, ctx: AuthContext): Promise<ChainDetailResponse> {
    const { chain } = await this.getChainRow(chainId);
    if (chain.status !== 'delivered') {
      throw new BadRequestException('仅待签收的成品可签收');
    }
    if (!this.auth.isRequesterOf(chain, ctx.member) && ctx.member.role !== 'admin') {
      throw new ForbiddenException('仅提单人或管理员可签收成品');
    }
    const now = new Date();
    await this.db
      .update(chainTable)
      .set({ status: 'closed', acceptedAt: now, closedAt: now, updatedAt: now })
      .where(eq(chainTable.id, chainId));
    await this.log(ctx.member.name, 'chain_accepted', chainId, null, `提单人 ${ctx.member.name} 签收成品 ${chain.code}，任务链收口`);
    return this.getChainDetail(chainId, ctx);
  }

  async reworkChainIssue(
    chainId: string,
    issueId: string,
    reason: string,
    ctx: AuthContext,
  ): Promise<ChainDetailResponse> {
    const { chain, issues } = await this.getChainRow(chainId);
    if (!this.auth.canViewChain(chain, issues, ctx.member)) {
      throw new ForbiddenException('无权查看该任务链');
    }
    if (chain.status !== 'delivered' && chain.status !== 'closed') {
      throw new BadRequestException('仅成品交付或已收口的任务链可返工');
    }
    if (!this.auth.isRequesterOf(chain, ctx.member) && ctx.member.role !== 'admin') {
      throw new ForbiddenException('仅提单人或管理员可发起返工');
    }
    const target = issues.find((i) => i.id === issueId);
    if (!target) throw new NotFoundException('环节不存在');
    if (target.status === 'cancelled') throw new BadRequestException('已作废的环节不可返工');
    const text = (reason ?? '').trim();
    if (!text) throw new BadRequestException('请填写返工原因');
    const now = new Date();
    await this.db
      .update(issueTable)
      .set({
        status: 'rework',
        rejectionReason: text,
        completedAt: null,
        startedAt: null,
        approvalLevel: 0,
        blocked: false,
        updatedAt: now,
      })
      .where(eq(issueTable.id, target.id));
    const downstream = issues.filter((i) => i.seq > target.seq);
    for (const item of downstream) {
      await this.db
        .update(issueTable)
        .set({
          status: 'cancelled',
          blocked: false,
          rejectionReason: `${REWORK_CASCADE_PREFIX}（${target.code}：${text}）`,
          completedAt: null,
          updatedAt: now,
        })
        .where(eq(issueTable.id, item.id));
    }
    await this.db
      .update(chainTable)
      .set({
        status: 'active',
        deliveredAt: null,
        acceptedAt: null,
        closedAt: null,
        conclusion: '',
        evidence: [],
        updatedAt: now,
      })
      .where(eq(chainTable.id, chainId));
    await this.log(
      ctx.member.name,
      'chain_rework',
      chainId,
      target.id,
      `返工 ${target.code}：${text}${downstream.length > 0 ? `；下游级联作废：${downstream.map((d) => d.code).join('、')}` : ''}`,
      downstream.map((d) => d.assigneeMemberId ?? '').filter(Boolean),
      'human',
      { targetIssueId: target.id, cascaded: downstream.map((d) => d.id) },
    );
    return this.getChainDetail(chainId, ctx);
  }

  async unlockDownstream(chainId: string): Promise<string[]> {
    const issues = await this.db
      .select()
      .from(issueTable)
      .where(eq(issueTable.chainId, chainId))
      .orderBy(issueTable.seq);
    const doneIds = new Set(issues.filter((i) => i.status === 'done').map((i) => i.id));
    const changed: string[] = [];
    for (const issue of issues) {
      const deps = asStringArray(issue.dependsOn);
      if (deps.length === 0) continue;
      const depsDone = deps.every((d) => doneIds.has(d));
      const isCascadeCancelled =
        issue.status === 'cancelled' && (issue.rejectionReason ?? '').startsWith(REWORK_CASCADE_PREFIX);
      if (depsDone && (issue.status === 'blocked' || isCascadeCancelled)) {
        await this.db
          .update(issueTable)
          .set({ status: 'pending', blocked: false, rejectionReason: '', updatedAt: new Date() })
          .where(eq(issueTable.id, issue.id));
        changed.push(issue.code);
        await this.log('系统', 'issue_unblocked', chainId, issue.id, `前置完成，${issue.code} 解锁进入待分派 ${isCascadeCancelled ? '（返工级联后恢复）' : ''}`, [], 'system');
      } else if (!depsDone && (issue.status === 'pending' || issue.status === 'blocked') && !issue.blocked) {
        await this.db
          .update(issueTable)
          .set({ status: 'blocked', blocked: true, updatedAt: new Date() })
          .where(eq(issueTable.id, issue.id));
      }
    }
    return changed;
  }

  async syncChainDelivery(chainId: string, actorName: string): Promise<boolean> {
    const { chain, issues } = await this.getChainRow(chainId);
    if (issues.length === 0) return false;
    if (!issues.every((i) => i.status === 'done')) return false;
    if (chain.status === 'delivered' || chain.status === 'closed') return false;
    const evidence: EvidenceItem[] = [];
    for (const issue of issues) {
      const creds = Array.isArray(issue.credentials)
        ? (issue.credentials as Array<Record<string, unknown>>)
        : [];
      for (const cred of creds) {
        const value = typeof cred.value === 'string' ? cred.value : '';
        const link = typeof cred.link === 'string' ? cred.link : '';
        evidence.push({
          name: `${issue.code} ${typeof cred.name === 'string' ? cred.name : '凭证'}`,
          url: link || (/^https?:\/\//.test(value) ? value : ''),
          note: `${value}${cred.submittedBy ? `｜${String(cred.submittedBy)}` : ''}`.slice(0, 300),
        });
      }
    }
    const now = new Date();
    await this.db
      .update(chainTable)
      .set({
        status: 'delivered',
        deliveredAt: now,
        conclusion: `链路 ${chain.code} 全部 ${issues.length} 个环节已收口，凭证齐全，交付提单人签收。`,
        evidence,
        updatedAt: now,
      })
      .where(eq(chainTable.id, chainId));
    await this.log('系统', 'chain_delivered', chainId, null, `${actorName} 收口最后一个环节，生成成品页与证据包（${evidence.length} 项凭证），等待提单人签收`, [], 'system');
    return true;
  }

  buildStageMeta(stage: ParseStage): { requiresApproval: boolean; credentialsRequired: unknown } {
    return {
      requiresApproval: stage.requiresApproval,
      credentialsRequired: mapRequirements(stage.credentialsRequired),
    };
  }

  static roundScore(value: number): number {
    return round2(value);
  }
}

export type { AgentRow, MemberRow };

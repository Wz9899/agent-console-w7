import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import {
  activityTable,
  agentTable,
  approvalTable,
  automationTable,
  chainTable,
  domainConfigTable,
  issueTable,
  memberTable,
  skillTable,
} from '@server/database/schema';
import {
  APPROVAL_LEVEL_LABELS,
  computeAdmissionBreakdown,
  evaluateHardGate,
  INBOX_BATCH_ACTIONS,
  isMemberRole,
  isIssueStatus,
  type AgentDetailResponse,
  type AgentUpsertRequest,
  type AutomationInfo,
  type AutomationLogInfo,
  type AutomationUpsertRequest,
  type DomainInfo,
  type InboxBatchRequest,
  type InboxItem,
  type InboxResponse,
  type IssueBatchResult,
  type IssueInfo,
  type MeResponse,
  type MemberDetailResponse,
  type MemberInfo,
  type MemberUpdateRequest,
  type OverviewResponse,
  type SaveDomainRequest,
  type SavedViewInfo,
  type SearchResponse,
  type SkillInfo,
  type SkillUpsertRequest,
} from '@shared/api.interface';
import { ChainService } from './chain.service';
import { ConsoleAuthService, type AuthContext, type ChainRow, type IssueRow } from './console-auth.service';
import {
  mapActivity,
  mapAgent,
  mapIssueWithLookup,
  mapMember,
  mapRequirements,
  mapSkill,
  type AgentRow,
  type LookupMaps,
} from './console.mapper';
import { asRecord, asStringArray, round1 } from './console.util';
import { IssueService } from './issue.service';
import { OnboardingService } from './onboarding.service';
import { ReportService } from './report.service';
import { SettingsService } from './settings.service';

const ACTIVE_FOR_LOAD = ['in_progress', 'waiting_approval', 'waiting_acceptance', 'rework', 'rejected'];
const DOMAIN_KEY_REGEX = /^[a-z][a-z0-9_]{1,40}$/;
const CRED_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/;

@Injectable()
export class ConsoleQueryService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
    private readonly chains: ChainService,
    private readonly reports: ReportService,
    private readonly settings: SettingsService,
    private readonly issues: IssueService,
    private readonly onboarding: OnboardingService,
  ) {}

  async getMe(ctx: AuthContext): Promise<MeResponse> {
    const active = await this.activeLoadByMember();
    const full = await this.db.select().from(memberTable).where(eq(memberTable.id, ctx.member.id)).limit(1);
    const row = full[0] ?? ctx.member;
    return {
      member: mapMember(row, active.get(row.id) ?? 0),
      permissions: ctx.permissions,
    };
  }

  private async activeLoadByMember(): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ assigneeMemberId: issueTable.assigneeMemberId })
      .from(issueTable)
      .where(inArray(issueTable.status, ACTIVE_FOR_LOAD));
    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.assigneeMemberId) {
        map.set(row.assigneeMemberId, (map.get(row.assigneeMemberId) ?? 0) + 1);
      }
    }
    return map;
  }

  async listMembers(): Promise<MemberInfo[]> {
    const rows = await this.db.select().from(memberTable).orderBy(asc(memberTable.createdAt));
    const load = await this.activeLoadByMember();
    return rows.map((row) => mapMember(row, load.get(row.id) ?? 0));
  }

  async updateMember(
    memberId: string,
    body: MemberUpdateRequest,
    ctx: AuthContext,
  ): Promise<MemberInfo[]> {
    if (!ctx.permissions.canManage) throw new ForbiddenException('仅管理员可调整成员角色与画像');
    const rows = await this.db.select().from(memberTable).where(eq(memberTable.id, memberId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('成员不存在');
    const patch: Partial<typeof memberTable.$inferInsert> = { updatedAt: new Date() };
    if (body.role !== undefined) {
      if (!isMemberRole(body.role)) throw new BadRequestException('角色非法');
      if (rows[0].role === 'admin' && body.role !== 'admin') {
        const adminCount = (await this.db.select().from(memberTable)).filter((m) => m.role === 'admin').length;
        if (adminCount <= 1) throw new BadRequestException('至少保留一名管理员');
      }
      patch.role = body.role;
    }
    if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 100);
    if (body.capacity !== undefined) {
      const cap = Number(body.capacity);
      if (!Number.isFinite(cap) || cap < 1 || cap > 99) throw new BadRequestException('容量需在 1-99 之间');
      patch.capacity = Math.round(cap);
    }
    if (body.domains !== undefined) {
      const domainRows = await this.db.select({ key: domainConfigTable.key }).from(domainConfigTable);
      const valid = new Set(domainRows.map((d) => d.key));
      patch.domains = asStringArray(body.domains).filter((d) => valid.has(d));
    }
    if (body.authorizedActions !== undefined) {
      patch.authorizedActions = asStringArray(body.authorizedActions).map((a) => a.trim()).filter(Boolean);
    }
    await this.db.update(memberTable).set(patch).where(eq(memberTable.id, memberId));
    return this.listMembers();
  }

  private async loadMaps(): Promise<{
    maps: LookupMaps;
    chainRows: ChainRow[];
    issueGroups: Map<string, IssueRow[]>;
  }> {
    const domains = await this.db.select().from(domainConfigTable);
    const members = await this.db.select().from(memberTable);
    const agents = await this.db.select().from(agentTable);
    const chains = await this.db.select().from(chainTable);
    const issues = await this.db.select().from(issueTable).orderBy(issueTable.seq);
    const groups = new Map<string, IssueRow[]>();
    for (const issue of issues) {
      const list = groups.get(issue.chainId) ?? [];
      list.push(issue);
      groups.set(issue.chainId, list);
    }
    return {
      maps: {
        domainName: new Map(domains.map((d) => [d.key, d.name])),
        domainCredentials: new Map(domains.map((d) => [d.key, mapRequirements(d.credentials)])),
        memberName: new Map(members.map((m) => [m.id, m.name])),
        agentName: new Map(agents.map((a) => [a.id, a.name])),
      },
      chainRows: chains,
      issueGroups: groups,
    };
  }

  private visibleIssueRows(
    rows: ChainRow[],
    issueGroups: Map<string, IssueRow[]>,
    ctx: AuthContext,
  ): { chain: ChainRow; issues: IssueRow[] }[] {
    const result: { chain: ChainRow; issues: IssueRow[] }[] = [];
    for (const chain of rows) {
      const issues = issueGroups.get(chain.id) ?? [];
      if (this.auth.canViewChain(chain, issues, ctx.member)) {
        result.push({ chain, issues });
      }
    }
    return result;
  }

  async getMemberDetail(memberId: string, ctx: AuthContext): Promise<MemberDetailResponse> {
    const rows = await this.db.select().from(memberTable).where(eq(memberTable.id, memberId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('成员不存在');
    const row = rows[0];
    const { maps, chainRows, issueGroups } = await this.loadMaps();
    const visible = this.visibleIssueRows(chainRows, issueGroups, ctx);
    const issues: IssueInfo[] = [];
    for (const group of visible) {
      for (const issue of group.issues) {
        if (issue.assigneeMemberId === memberId || issue.deciderMemberId === memberId) {
          issues.push(mapIssueWithLookup(issue, group.chain, maps));
        }
      }
    }
    issues.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const activeLoad = issues.filter((i) => ACTIVE_FOR_LOAD.includes(i.status)).length;
    const member = mapMember(row, activeLoad);
    return {
      member,
      issues,
      stats: {
        successRate: row.cases > 0 ? round1((row.success / row.cases) * 100) : 0,
        activeLoad,
        remaining: Math.max(0, row.capacity - activeLoad),
      },
    };
  }

  async listAgents(): Promise<ReturnType<typeof mapAgent>[]> {
    const rows = await this.db.select().from(agentTable).orderBy(asc(agentTable.createdAt));
    return rows.map(mapAgent);
  }

  async getAgentDetail(agentId: string, ctx: AuthContext): Promise<AgentDetailResponse> {
    const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('智能体不存在');
    const { maps, chainRows, issueGroups } = await this.loadMaps();
    const visible = this.visibleIssueRows(chainRows, issueGroups, ctx);
    const issues: IssueInfo[] = [];
    for (const group of visible) {
      for (const issue of group.issues) {
        if (issue.assigneeAgentId === agentId) {
          issues.push(mapIssueWithLookup(issue, group.chain, maps));
        }
      }
    }
    issues.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const skillRows = await this.db.select().from(skillTable);
    const skills = skillRows.map(mapSkill).filter((s) => s.agentIds.includes(agentId));
    const engine = await this.settings.getEngine();
    const onboarding = await this.onboarding.findAgentMeta(agentId);
    return {
      agent: mapAgent(rows[0]),
      issues,
      skills,
      threshold: engine.admissionThreshold,
      onboarding,
    };
  }

  async upsertAgent(body: AgentUpsertRequest, ctx: AuthContext, agentId?: string): Promise<AgentDetailResponse> {
    if (!ctx.permissions.canManageAgents) throw new ForbiddenException('仅管理员可注册或编辑智能体');
    const name = (body.name ?? '').trim();
    if (!name) throw new BadRequestException('智能体名称不能为空');
    const domainRows = await this.db.select().from(domainConfigTable);
    const validKeys = new Set(domainRows.map((d) => d.key));
    const domains = asStringArray(body.domains).filter((d) => validKeys.has(d));
    if (domains.length === 0) throw new BadRequestException('至少绑定一个有效域');
    const intOrNull = (v: number | null | undefined, label: string): number | null => {
      if (v === null || v === undefined) return null;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        throw new BadRequestException(`${label}需为非负数`);
      }
      return Math.round(v);
    };
    const assertions = intOrNull(body.assertions, '断言数');
    const runs = intOrNull(body.runs, '跑批数');
    const nodes = intOrNull(body.nodes, '节点数');
    const admissionScore = computeAdmissionBreakdown(assertions, runs, nodes).total;
    const repoUrl = (body.repoUrl ?? '').trim().slice(0, 500);
    const entryCmd = (body.entryCmd ?? '').trim().slice(0, 200);
    const storedGate = (body.hardGate ?? '').trim() || null;
    const gate = evaluateHardGate({
      repoUrl,
      entryCmd,
      assertions,
      runs,
      nodes,
      storedReason: storedGate,
    });
    const hardGate = gate.reason;
    const values = {
      name: name.slice(0, 200),
      domains,
      tags: asStringArray(body.tags).map((t) => t.trim()).filter(Boolean),
      repoUrl,
      entryCmd,
      assertions,
      runs,
      nodes,
      maintainer: (body.maintainer ?? '').trim().slice(0, 100),
      admissionScore,
      hardGate,
      summary: (body.summary ?? '').trim().slice(0, 1000),
    };
    let savedId = agentId ?? '';
    if (agentId) {
      const existing = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
      if (existing.length === 0) throw new NotFoundException('智能体不存在');
      const prev = existing[0];
      let status = prev.status;
      if (hardGate) status = 'blocked';
      else if (status === 'blocked') status = 'unlisted';
      await this.db
        .update(agentTable)
        .set({ ...values, status, updatedAt: new Date() })
        .where(eq(agentTable.id, agentId));
    } else {
      const status = hardGate ? 'blocked' : 'unlisted';
      const inserted = await this.db
        .insert(agentTable)
        .values({ ...values, status })
        .returning();
      savedId = inserted[0].id;
    }
    return this.getAgentDetail(savedId, ctx);
  }

  async updateAgentStatus(agentId: string, status: string, ctx: AuthContext): Promise<AgentDetailResponse> {
    if (!ctx.permissions.canManageAgents) throw new ForbiddenException('仅管理员可上架或下架智能体');
    if (status !== 'listed' && status !== 'unlisted' && status !== 'blocked') {
      throw new BadRequestException('状态非法');
    }
    const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('智能体不存在');
    const agent = rows[0];
    const computed = mapAgent(agent);
    const verifiedDirect = asStringArray(agent.tags).includes('三验通过');
    if (status === 'listed') {
      if (asStringArray(agent.tags).includes('未验证')) {
        throw new BadRequestException('未通过三验的记录仅登记未验证，不可上架');
      }
      if (computed.hardGate) throw new BadRequestException(`硬闸未通过：${computed.hardGate}`);
      const engine = await this.settings.getEngine();
      if (
        !verifiedDirect &&
        (computed.admissionScore === null || computed.admissionScore < engine.admissionThreshold)
      ) {
        throw new BadRequestException(
          `准入分 ${computed.admissionScore ?? '—'} 低于阈值 ${engine.admissionThreshold}，不可上架`,
        );
      }
    }
    await this.db
      .update(agentTable)
      .set({ status, updatedAt: new Date() })
      .where(eq(agentTable.id, agentId));
    return this.getAgentDetail(agentId, ctx);
  }

  async listSkills(): Promise<SkillInfo[]> {
    const rows = await this.db.select().from(skillTable).orderBy(desc(skillTable.createdAt));
    const issueDomains = await this.db.select({ domainKey: issueTable.domainKey }).from(issueTable);
    const domainCounts = new Map<string, number>();
    for (const row of issueDomains) {
      domainCounts.set(row.domainKey, (domainCounts.get(row.domainKey) ?? 0) + 1);
    }
    return rows.map((row) => {
      const mapped = mapSkill(row);
      const linked = mapped.domainKey ? domainCounts.get(mapped.domainKey) ?? 0 : 0;
      return { ...mapped, refCount: mapped.refCount + linked };
    });
  }

  async upsertSkill(body: SkillUpsertRequest, ctx: AuthContext, skillId?: string): Promise<SkillInfo[]> {
    if (!ctx.permissions.canManage) throw new ForbiddenException('仅管理员可维护技能库');
    const name = (body.name ?? '').trim();
    if (!name) throw new BadRequestException('技能名称不能为空');
    const domainKey = (body.domainKey ?? '').trim();
    if (domainKey) {
      const exists = await this.db
        .select({ id: domainConfigTable.id })
        .from(domainConfigTable)
        .where(eq(domainConfigTable.key, domainKey))
        .limit(1);
      if (exists.length === 0) throw new BadRequestException('所选域不存在');
    }
    const agentIdsRaw = asStringArray(body.agentIds);
    let agentIds: string[] = [];
    if (agentIdsRaw.length > 0) {
      const agentRows = await this.db.select({ id: agentTable.id }).from(agentTable).where(inArray(agentTable.id, agentIdsRaw));
      agentIds = agentRows.map((a) => a.id);
    }
    const values = {
      name: name.slice(0, 200),
      domainKey: domainKey || null,
      description: (body.description ?? '').trim().slice(0, 1000),
      content: (body.content ?? '').slice(0, 20000),
      agentIds,
    };
    if (skillId) {
      const existing = await this.db.select().from(skillTable).where(eq(skillTable.id, skillId)).limit(1);
      if (existing.length === 0) throw new NotFoundException('技能不存在');
      await this.db
        .update(skillTable)
        .set({ ...values, version: existing[0].version + 1, updatedAt: new Date() })
        .where(eq(skillTable.id, skillId));
    } else {
      await this.db.insert(skillTable).values({ ...values, version: 1, refCount: 0 });
    }
    return this.listSkills();
  }

  async listDomains(): Promise<DomainInfo[]> {
    return this.chains.listDomainInfos(true);
  }

  async saveDomain(body: SaveDomainRequest, ctx: AuthContext): Promise<DomainInfo[]> {
    if (!ctx.permissions.canManage) throw new ForbiddenException('仅管理员可维护域配置');
    const key = (body.key ?? '').trim();
    const name = (body.name ?? '').trim();
    if (!DOMAIN_KEY_REGEX.test(key)) {
      throw new BadRequestException('域标识需为 2-41 位小写字母、数字或下划线，且以字母开头');
    }
    if (!name) throw new BadRequestException('域名称不能为空');
    const slaHours = Number(body.slaHours);
    if (!Number.isFinite(slaHours) || slaHours < 1 || slaHours > 720) {
      throw new BadRequestException('SLA 小时数需在 1-720 之间');
    }
    const creds = Array.isArray(body.credentials) ? body.credentials : [];
    const seen = new Set<string>();
    const credentials = creds.map((c, idx) => {
      const ck = (c.key ?? '').trim();
      const cn = (c.name ?? '').trim();
      if (!CRED_KEY_REGEX.test(ck)) {
        throw new BadRequestException(`第 ${idx + 1} 项凭证的键需以字母开头，只含字母数字下划线`);
      }
      if (!cn) throw new BadRequestException(`第 ${idx + 1} 项凭证缺少名称`);
      if (seen.has(ck)) throw new BadRequestException(`凭证键 ${ck} 重复`);
      seen.add(ck);
      const source = ['manual', 'gitlab', 'ci', 'feishu_approval', 'asset'].includes(c.source ?? '')
        ? c.source
        : 'manual';
      return { key: ck, name: cn, hint: (c.hint ?? '').trim().slice(0, 200), source };
    });
    const keywords = asStringArray(body.keywords)
      .map((k) => k.trim())
      .filter((k) => k.length > 0)
      .slice(0, 30);
    const existingRows = await this.db
      .select()
      .from(domainConfigTable)
      .where(eq(domainConfigTable.key, key))
      .limit(1);
    const isNew = existingRows.length === 0;
    if (isNew && existingRows.length === 0) {
      const all = await this.db.select({ sortOrder: domainConfigTable.sortOrder }).from(domainConfigTable);
      const maxOrder = all.reduce((m, r) => Math.max(m, r.sortOrder), 0);
      await this.db.insert(domainConfigTable).values({
        key,
        name: name.slice(0, 100),
        description: (body.description ?? '').trim().slice(0, 500),
        highRisk: !!body.highRisk,
        credentials,
        isActive: body.isActive === undefined ? true : !!body.isActive,
        sortOrder: existingRows[0]?.sortOrder ?? maxOrder + 1,
        slaHours,
        keywords,
      });
    } else {
      const prev = existingRows[0];
      await this.db
        .update(domainConfigTable)
        .set({
          name: name.slice(0, 100),
          description: (body.description ?? '').trim().slice(0, 500),
          highRisk: !!body.highRisk,
          credentials,
          isActive: body.isActive === undefined ? prev.isActive : !!body.isActive,
          slaHours,
          keywords,
          updatedAt: new Date(),
        })
        .where(eq(domainConfigTable.key, key));
    }
    const agentIds = asStringArray(body.agentIds);
    const memberIds = asStringArray(body.memberIds);
    const agents = await this.db.select().from(agentTable);
    for (const agent of agents) {
      const current = asStringArray(agent.domains);
      const shouldHave = agentIds.includes(agent.id);
      const has = current.includes(key);
      if (shouldHave === has) continue;
      const next = shouldHave ? [...current, key] : current.filter((d) => d !== key);
      await this.db
        .update(agentTable)
        .set({ domains: next, updatedAt: new Date() })
        .where(eq(agentTable.id, agent.id));
    }
    const members = await this.db.select().from(memberTable);
    for (const member of members) {
      const current = asStringArray(member.domains);
      const shouldHave = memberIds.includes(member.id);
      const has = current.includes(key);
      if (shouldHave === has) continue;
      const next = shouldHave ? [...current, key] : current.filter((d) => d !== key);
      await this.db
        .update(memberTable)
        .set({ domains: next, updatedAt: new Date() })
        .where(eq(memberTable.id, member.id));
    }
    return this.listDomains();
  }

  async listAutomations(): Promise<AutomationInfo[]> {
    const rows = await this.db.select().from(automationTable).orderBy(asc(automationTable.createdAt));
    const acts = await this.db
      .select()
      .from(activityTable)
      .where(eq(activityTable.action, 'automation_run'))
      .orderBy(desc(activityTable.createdAt))
      .limit(300);
    return rows.map((row) => {
      const logs: AutomationLogInfo[] = acts
        .filter((a) => {
          const meta = a.meta as Record<string, unknown> | null;
          return meta && meta.automationKey === row.key;
        })
        .slice(0, 10)
        .map((a) => ({
          id: a.id,
          detail: a.detail ?? '',
          createdAt: new Date(a.createdAt).toISOString(),
        }));
      return {
        id: row.id,
        key: row.key,
        name: row.name,
        description: row.description ?? '',
        triggerType: row.triggerType,
        enabled: row.enabled,
        runCount: row.runCount,
        lastRunAt: row.lastRunAt ? new Date(row.lastRunAt).toISOString() : null,
        config:
          row.config && typeof row.config === 'object'
            ? JSON.stringify(row.config)
            : String(row.config ?? '{}'),
        logs,
      };
    });
  }

  async upsertAutomation(
    body: AutomationUpsertRequest,
    ctx: AuthContext,
    id?: string,
  ): Promise<AutomationInfo[]> {
    if (!ctx.permissions.canManage) throw new ForbiddenException('仅管理员可维护自动化规则');
    const name = (body.name ?? '').trim();
    if (!name) throw new BadRequestException('规则名称不能为空');
    const triggerType = (body.triggerType ?? '').trim();
    if (!triggerType) throw new BadRequestException('请选择触发类型');
    let config: unknown = {};
    try {
      config = body.config ? JSON.parse(body.config) : {};
    } catch {
      throw new BadRequestException('配置需为合法 JSON');
    }
    if (id) {
      const existing = await this.db.select().from(automationTable).where(eq(automationTable.id, id)).limit(1);
      if (existing.length === 0) throw new NotFoundException('规则不存在');
      await this.db
        .update(automationTable)
        .set({
          name: name.slice(0, 100),
          description: (body.description ?? '').trim().slice(0, 500),
          triggerType,
          config,
          updatedAt: new Date(),
        })
        .where(eq(automationTable.id, id));
    } else {
      const key = `auto_${Date.now().toString(36)}`;
      await this.db.insert(automationTable).values({
        key,
        name: name.slice(0, 100),
        description: (body.description ?? '').trim().slice(0, 500),
        triggerType,
        enabled: true,
        config,
      });
    }
    return this.listAutomations();
  }

  async toggleAutomation(id: string, enabled: boolean, ctx: AuthContext): Promise<AutomationInfo[]> {
    if (!ctx.permissions.canManage) throw new ForbiddenException('仅管理员可启停自动化规则');
    const existing = await this.db.select().from(automationTable).where(eq(automationTable.id, id)).limit(1);
    if (existing.length === 0) throw new NotFoundException('规则不存在');
    await this.db
      .update(automationTable)
      .set({ enabled: !!enabled, updatedAt: new Date() })
      .where(eq(automationTable.id, id));
    return this.listAutomations();
  }

  async getInbox(ctx: AuthContext): Promise<InboxResponse> {
    const { maps, chainRows, issueGroups } = await this.loadMaps();
    const visible = this.visibleIssueRows(chainRows, issueGroups, ctx);
    const visibleChainMap = new Map(visible.map((v) => [v.chain.id, v]));
    const now = Date.now();
    const items: InboxItem[] = [];

    if (ctx.permissions.canApprove) {
      const approvals = await this.db
        .select()
        .from(approvalTable)
        .where(eq(approvalTable.status, 'pending'))
        .orderBy(desc(approvalTable.createdAt));
      for (const approval of approvals) {
        const group = visibleChainMap.get(approval.chainId);
        if (!group) continue;
        const issue = group.issues.find((i) => i.id === approval.issueId);
        if (!issue || issue.status !== 'waiting_approval') continue;
        if (approval.level === 'admin' && ctx.member.role !== 'admin') continue;
        items.push({
          id: `approval:${approval.id}`,
          kind: 'approval',
          title: `待审批：${issue.code} ${issue.title}`,
          description: `${APPROVAL_LEVEL_LABELS[approval.level === 'admin' ? 'admin' : 'leader']} · ${group.chain.code} ${group.chain.title}`,
          chainId: group.chain.id,
          issueId: issue.id,
          createdAt: new Date(approval.createdAt).toISOString(),
        });
      }
    }

    for (const group of visible) {
      for (const issue of group.issues) {
        if (
          issue.status === 'rejected' &&
          (issue.assigneeMemberId === ctx.member.id || issue.deciderMemberId === ctx.member.id)
        ) {
          items.push({
            id: `rejected:${issue.id}`,
            kind: 'rejected',
            title: `被退回：${issue.code} ${issue.title}`,
            description: issue.rejectionReason || '凭证不全，请补齐后重新提交',
            chainId: group.chain.id,
            issueId: issue.id,
            createdAt: new Date(issue.updatedAt).toISOString(),
          });
        }
        if (
          issue.status !== 'done' &&
          issue.status !== 'cancelled' &&
          issue.slaDueAt &&
          new Date(issue.slaDueAt).getTime() < now &&
          (ctx.permissions.canSeeAll ||
            this.auth.isRequesterOf(group.chain, ctx.member) ||
            issue.assigneeMemberId === ctx.member.id ||
            issue.deciderMemberId === ctx.member.id ||
            ctx.member.role === 'leader')
        ) {
          const hours = round1((now - new Date(issue.slaDueAt).getTime()) / 3600000);
          const mapped = mapIssueWithLookup(issue, group.chain, maps);
          items.push({
            id: `overdue:${issue.id}`,
            kind: 'overdue',
            title: `SLA 逾期：${issue.code} ${issue.title}`,
            description: `${mapped.assigneeLabel} · 已逾期 ${hours} 小时 · ${group.chain.code}`,
            chainId: group.chain.id,
            issueId: issue.id,
            createdAt: new Date(issue.slaDueAt).toISOString(),
          });
        }
      }
      if (group.chain.status === 'delivered' && this.auth.isRequesterOf(group.chain, ctx.member)) {
        items.push({
          id: `accept:${group.chain.id}`,
          kind: 'accept',
          title: `待签收：${group.chain.code} ${group.chain.title}`,
          description: `成品已交付，共 ${group.chain.evidence ? (Array.isArray(group.chain.evidence) ? group.chain.evidence.length : 0) : 0} 项证据，等待你签收`,
          chainId: group.chain.id,
          issueId: null,
          createdAt: new Date(group.chain.deliveredAt ?? group.chain.updatedAt).toISOString(),
        });
      }
    }

    const mentionActs = await this.db
      .select()
      .from(activityTable)
      .orderBy(desc(activityTable.createdAt))
      .limit(200);
    for (const act of mentionActs) {
      const mentions = asStringArray(act.mentions);
      if (!mentions.includes(ctx.member.id)) continue;
      if (!act.chainId || !visibleChainMap.has(act.chainId)) continue;
      items.push({
        id: `mention:${act.id}`,
        kind: 'mention',
        title: `被 @：${act.actorName} · ${act.action}`,
        description: (act.detail ?? '').slice(0, 200),
        chainId: act.chainId,
        issueId: act.issueId,
        createdAt: new Date(act.createdAt).toISOString(),
      });
    }

    const dismissedRaw = await this.settings.rawJson(`inbox_dismissed:${ctx.member.id}`);
    const dismissed = new Set(asStringArray(asRecord(dismissedRaw).ids));
    const activeItems = items.filter((i) => !dismissed.has(i.id));
    activeItems.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const readAt = await this.settings.getInboxReadAt(ctx.member.id);
    const readTime = readAt ? new Date(readAt).getTime() : 0;
    const unreadCount = activeItems.filter((i) => new Date(i.createdAt).getTime() > readTime).length;
    return { items: activeItems.slice(0, 120), unreadCount };
  }

  async dismissInboxItems(memberId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const dismissedRaw = await this.settings.rawJson(`inbox_dismissed:${memberId}`);
    const prev = asStringArray(asRecord(dismissedRaw).ids);
    const merged = Array.from(new Set([...prev, ...ids])).slice(-500);
    await this.settings.setRaw(`inbox_dismissed:${memberId}`, { ids: merged });
  }

  async batchInbox(input: InboxBatchRequest, ctx: AuthContext): Promise<IssueBatchResult[]> {
    const action = input?.action;
    if (!INBOX_BATCH_ACTIONS.includes(action)) {
      throw new BadRequestException('批量处理动作非法');
    }
    const ids = Array.from(new Set(input.itemIds ?? [])).filter(Boolean);
    if (ids.length === 0) throw new BadRequestException('请选择至少一条待办');
    const results: IssueBatchResult[] = [];
    const dismissIds: string[] = [];
    for (const itemId of ids) {
      const [kind, targetId] = itemId.split(':');
      try {
        if (action === 'approve' || action === 'reject') {
          if (kind !== 'approval') throw new BadRequestException('仅待审批事项支持批量审批');
          const rows = await this.db
            .select()
            .from(approvalTable)
            .where(eq(approvalTable.id, targetId))
            .limit(1);
          if (rows.length === 0) throw new NotFoundException('审批记录不存在');
          if (rows[0].status !== 'pending') throw new BadRequestException('该审批已处理');
          const detail = await this.issues.approveIssue(
            rows[0].issueId,
            {
              action,
              comment: action === 'reject' ? '收件箱批量驳回' : '收件箱批量通过',
            },
            ctx,
          );
          results.push({
            issueId: detail.issue.id,
            code: detail.issue.code,
            ok: true,
            message: action === 'reject' ? '已驳回' : '已通过',
          });
        } else if (action === 'accept') {
          if (kind !== 'accept') throw new BadRequestException('仅待签收事项支持批量签收');
          const detail = await this.chains.acceptChain(targetId, ctx);
          results.push({
            issueId: detail.chain.id,
            code: detail.chain.code,
            ok: true,
            message: '已签收收口',
          });
        } else {
          if (kind === 'approval' || kind === 'accept') {
            throw new BadRequestException('审批与签收需真实处理，不能仅标记已处理');
          }
          dismissIds.push(itemId);
          results.push({ issueId: itemId, code: kind ?? '', ok: true, message: '已标记处理' });
        }
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        const message = error instanceof Error ? error.message : '处理失败';
        results.push({ issueId: itemId, code: kind ?? '', ok: false, message });
      }
    }
    if (dismissIds.length > 0) await this.dismissInboxItems(ctx.member.id, dismissIds);
    return results;
  }

  async markInboxRead(ctx: AuthContext): Promise<{ at: string }> {
    const at = await this.settings.markInboxRead(ctx.member.id);
    return { at };
  }

  async getOverview(ctx: AuthContext): Promise<OverviewResponse> {
    const reports = await this.reports.getReports(ctx);
    const domains = await this.db.select({ key: domainConfigTable.key }).from(domainConfigTable).where(eq(domainConfigTable.isActive, true));
    const inbox = await this.getInbox(ctx);
    const all = await this.chains.listChains(ctx, 200);
    const activeChains = all
      .filter((c) => c.status === 'active')
      .sort((a, b) => Number(b.overdue) - Number(a.overdue))
      .slice(0, 6);
    const recentActs = await this.db
      .select()
      .from(activityTable)
      .orderBy(desc(activityTable.createdAt))
      .limit(40);
    const { chainRows } = await this.loadMaps();
    const visibleIds = new Set(all.map((c) => c.id));
    void chainRows;
    const recentActivities = recentActs
      .filter((a) => !a.chainId || visibleIds.has(a.chainId))
      .slice(0, 15)
      .map(mapActivity);
    return {
      reports,
      domainCount: domains.length,
      inboxUnread: inbox.unreadCount,
      todayPending: inbox.items.length,
      slaOverdue: reports.overdueIssues.length,
      activeChains,
      recentActivities,
    };
  }

  async search(qRaw: string, ctx: AuthContext): Promise<SearchResponse> {
    const q = (qRaw ?? '').trim();
    if (!q) {
      return { chains: [], issues: [], agents: [], members: [], domains: [] };
    }
    const like = `%${q}%`;
    const { chainRows, issueGroups } = await this.loadMaps();
    const visible = this.visibleIssueRows(chainRows, issueGroups, ctx);
    const chainsRes = visible
      .filter((v) => v.chain.code.toLowerCase().includes(q.toLowerCase()) || v.chain.title.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 10)
      .map((v) => ({
        id: v.chain.id,
        code: v.chain.code,
        title: v.chain.title,
        status: (v.chain.status as SearchResponse['chains'][number]['status']) ?? 'active',
      }));
    const issuesRes: SearchResponse['issues'] = [];
    for (const v of visible) {
      for (const issue of v.issues) {
        if (
          issue.code.toLowerCase().includes(q.toLowerCase()) ||
          issue.title.toLowerCase().includes(q.toLowerCase())
        ) {
          issuesRes.push({
            id: issue.id,
            code: issue.code,
            title: issue.title,
            status: isIssueStatus(issue.status) ? issue.status : 'pending',
            chainId: issue.chainId,
          });
        }
        if (issuesRes.length >= 20) break;
      }
      if (issuesRes.length >= 20) break;
    }
    const agentRows = await this.db.select().from(agentTable).where(ilike(agentTable.name, like)).limit(10);
    const memberRows = await this.db
      .select()
      .from(memberTable)
      .where(or(ilike(memberTable.name, like), ilike(memberTable.title, like)))
      .limit(10);
    const domainRows = await this.db
      .select()
      .from(domainConfigTable)
      .where(or(ilike(domainConfigTable.name, like), ilike(domainConfigTable.key, like), ilike(domainConfigTable.description, like)))
      .limit(10);
    void or;
    return {
      chains: chainsRes,
      issues: issuesRes,
      agents: agentRows.map((a) => ({
        id: a.id,
        name: a.name,
        status: (a.status as SearchResponse['agents'][number]['status']) ?? 'unlisted',
      })),
      members: memberRows.map((m) => ({
        id: m.id,
        name: m.name,
        role: isMemberRole(m.role) ? m.role : 'requester',
      })),
      domains: domainRows.map((d) => ({ key: d.key, name: d.name })),
    };
  }

  async addSavedView(view: Omit<SavedViewInfo, 'id'>, ctx: AuthContext): Promise<SavedViewInfo[]> {
    const name = (view.name ?? '').trim();
    if (!name) throw new BadRequestException('视图名称不能为空');
    const current = await this.settings.getSavedViews(ctx.member.id);
    const next: SavedViewInfo[] = [
      ...current,
      {
        id: `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.slice(0, 40),
        view: view.view ?? 'board',
        status: view.status ?? '',
        domainKey: view.domainKey ?? '',
        assigneeType: view.assigneeType ?? '',
      },
    ].slice(-20);
    return this.settings.saveViews(ctx.member.id, next);
  }

  async removeSavedView(viewId: string, ctx: AuthContext): Promise<SavedViewInfo[]> {
    const current = await this.settings.getSavedViews(ctx.member.id);
    return this.settings.saveViews(
      ctx.member.id,
      current.filter((v) => v.id !== viewId),
    );
  }

  async listAgentsByDomain(domainKey: string): Promise<AgentRow[]> {
    const agents = await this.db
      .select()
      .from(agentTable)
      .where(eq(agentTable.status, 'listed'));
    return agents.filter((a) => asStringArray(a.domains).includes(domainKey));
  }
}

export const __agentRowType: AgentRow | null = null;
export const __andEq = and;

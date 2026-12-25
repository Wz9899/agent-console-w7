import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  activityTable,
  agentMemoryTable,
  agentTable,
  approvalTable,
  domainConfigTable,
  issueTable,
  memberTable,
  skillTable,
} from '@server/database/schema';
import {
  APPROVAL_LEVEL_LABELS,
  ASSIGNEE_TYPE_LABELS,
  ASSIGNEE_TYPES,
  CREDENTIAL_SOURCES,
  CREDENTIAL_SOURCE_LABELS,
  ISSUE_STATUS_LABELS,
  type AssignIssueRequest,
  type CandidateItem,
  type CandidateResponse,
  type CredentialRequirement,
  type CredentialValue,
  type IssueBatchResult,
  type IssueDetailResponse,
  type IssueInfo,
  type RouteScore,
  type SubmitResult,
  type UpstreamRef,
  type UpdateIssueCredentialRequirementsRequest,
  type UpdateIssueRequest,
} from '@shared/api.interface';
import {
  credentialRequirementsEqual,
  filterDisabledCredentials,
  mergeCredentialRequirements,
  normalizeCredentialRequirement,
  validateCredentialValue,
} from '@shared/credential-guide';
import { ChainService } from './chain.service';
import { ConsoleAuthService, type AuthContext, type ChainRow, type IssueRow } from './console-auth.service';
import {
  APPROVAL_REJECT_PREFIX,
  CREDENTIAL_MISSING_PREFIX,
} from './console.constants';
import {
  mapActivity,
  mapApproval,
  mapAgent,
  mapIssueWithLookup,
  mapRequirements,
  mapRouteScore,
  mapSkill,
  type AgentRow,
  type LookupMaps,
} from './console.mapper';
import { asStringArray, round2 } from './console.util';
import { AgentRunnerService } from './agent-runner.service';
import { RouteService } from './route.service';
import { SettingsService } from './settings.service';

export interface SubmitCredentialsInput {
  credentials: Array<{ key: string; value?: string; link?: string }>;
}

export interface ApproveIssueInput {
  action: 'approve' | 'reject';
  comment?: string;
}

export interface BatchStatusInput {
  issueIds: string[];
  action: 'reset' | 'cancel';
}

@Injectable()
export class IssueService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
    private readonly chains: ChainService,
    private readonly routes: RouteService,
    private readonly settings: SettingsService,
    private readonly runner: AgentRunnerService,
  ) {}

  private async requireIssue(issueId: string): Promise<{ issue: IssueRow; chain: ChainRow; siblings: IssueRow[] }> {
    const rows = await this.db.select().from(issueTable).where(eq(issueTable.id, issueId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('环节不存在');
    const { chain, issues } = await this.chains.getChainRow(rows[0].chainId);
    return { issue: rows[0], chain, siblings: issues };
  }

  private async logIssue(
    actorName: string,
    action: string,
    chainId: string,
    issueId: string,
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

  private async loadLookups(): Promise<LookupMaps> {
    const domainRows = await this.db.select().from(domainConfigTable);
    const memberRows = await this.db.select().from(memberTable);
    const agentRows = await this.db.select().from(agentTable);
    return {
      domainName: new Map(domainRows.map((d) => [d.key, d.name])),
      domainCredentials: new Map(
        domainRows.map((d) => [d.key, mapRequirements(d.credentials)]),
      ),
      memberName: new Map(memberRows.map((m) => [m.id, m.name])),
      agentName: new Map(agentRows.map((a) => [a.id, a.name])),
    };
  }

  async getIssueDetail(issueId: string, ctx: AuthContext): Promise<IssueDetailResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    const maps = await this.loadLookups();
    const info = mapIssueWithLookup(issue, chain, maps);
    const ref = (row: IssueRow): UpstreamRef => ({
      id: row.id,
      code: row.code,
      title: row.title,
      status: (row.status as UpstreamRef['status']) ?? 'pending',
    });
    const depIds = new Set(asStringArray(issue.dependsOn));
    const upstream = siblings.filter((s) => depIds.has(s.id)).map(ref);
    const downstream = siblings
      .filter((s) => asStringArray(s.dependsOn).includes(issue.id))
      .map(ref);
    const activityRows = await this.db
      .select()
      .from(activityTable)
      .where(eq(activityTable.issueId, issueId))
      .orderBy(asc(activityTable.createdAt));
    const approvalRows = await this.db
      .select()
      .from(approvalTable)
      .where(eq(approvalTable.issueId, issueId))
      .orderBy(asc(approvalTable.createdAt));
    const linkedSkills = await this.findLinkedSkills(issue.domainKey);
    const approvals = approvalRows.map((row) =>
      mapApproval(
        row,
        { code: issue.code, title: issue.title },
        chain.code,
        maps.memberName.get(row.approverMemberId ?? '') ?? '',
      ),
    );
    return {
      issue: info,
      upstream,
      downstream,
      activities: activityRows.map(mapActivity),
      approvals,
      permissions: ctx.permissions,
      linkedSkills: linkedSkills.filter((s) => s.domainKey === issue.domainKey),
    };
  }

  private async findLinkedSkills(domainKey: string) {
    const rows = await this.db.select().from(skillTable);
    return rows
      .map(mapSkill)
      .filter((s) => s.domainKey === domainKey && s.agentIds.length > 0);
  }

  async getIssueCandidates(
    issueId: string,
    ctx: AuthContext,
    includeAllAgents = false,
  ): Promise<CandidateResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    const includeAll = ctx.member.role === 'admin' && includeAllAgents === true;
    const result = await this.routes.getCandidates(issue.domainKey, includeAll);
    const candidates: CandidateItem[] = result.candidates.filter((candidate: CandidateItem) => {
      if (candidate.kind !== 'agent') return true;
      if (candidate.meta.status !== 'listed') return false;
      return !candidate.blockers.some(
        (blocker: string) => blocker.includes('未通过三验') || blocker.includes('硬闸未过'),
      );
    });
    return {
      ...result,
      candidates,
      topPick: candidates.find((candidate: CandidateItem) => candidate.recommendedAction === 'direct') ?? null,
      hybrid: candidates.find((candidate: CandidateItem) => candidate.recommendedAction === 'hybrid') ?? null,
    };
  }

  private async loadEffectiveRequirements(issue: IssueRow): Promise<{
    domainRequirements: CredentialRequirement[];
    merged: CredentialRequirement[];
    disabledKeys: string[];
    effective: CredentialRequirement[];
  }> {
    const domainRows = await this.db
      .select()
      .from(domainConfigTable)
      .where(eq(domainConfigTable.key, issue.domainKey))
      .limit(1);
    const domainRequirements: CredentialRequirement[] = domainRows.length > 0
      ? mapRequirements(domainRows[0].credentials)
      : [];
    const merged: CredentialRequirement[] = mergeCredentialRequirements(
      domainRequirements,
      mapRequirements(issue.credentialsRequired),
    );
    const disabledKeys: string[] = asStringArray(issue.credentialsDisabled);
    return {
      domainRequirements,
      merged,
      disabledKeys,
      effective: filterDisabledCredentials(merged, disabledKeys),
    };
  }

  async updateIssue(
    issueId: string,
    input: UpdateIssueRequest,
    ctx: AuthContext,
  ): Promise<IssueDetailResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    if (!ctx.permissions.canDispatch) {
      throw new ForbiddenException('仅管理员或组长可编辑环节');
    }
    const now = new Date();
    const patch: Partial<typeof issueTable.$inferInsert> = { updatedAt: now };
    const logs: Array<{
      action: string;
      detail: string;
      meta?: Record<string, unknown>;
    }> = [];

    if (typeof input.title === 'string') {
      const title = input.title.trim();
      if (!title) throw new BadRequestException('环节标题不能为空');
      if (title.length > 300) throw new BadRequestException('环节标题不能超过 300 字');
      if (title !== issue.title) {
        patch.title = title;
        logs.push({
          action: 'issue_updated',
          detail: `环节标题由「${issue.title}」改为「${title}」`,
        });
      }
    }

    if (typeof input.domainKey === 'string' && input.domainKey !== issue.domainKey) {
      const newDomainRows = await this.db
        .select()
        .from(domainConfigTable)
        .where(eq(domainConfigTable.key, input.domainKey))
        .limit(1);
      if (newDomainRows.length === 0) {
        throw new BadRequestException(`域「${input.domainKey}」不存在`);
      }
      const newDomain = newDomainRows[0];
      if (!newDomain.isActive) {
        throw new BadRequestException(`域「${newDomain.name}」已停用`);
      }
      const oldDomainRows = await this.db
        .select()
        .from(domainConfigTable)
        .where(eq(domainConfigTable.key, issue.domainKey))
        .limit(1);
      const oldDomainName: string = oldDomainRows[0]?.name ?? issue.domainKey;
      const oldDomainRequirements: CredentialRequirement[] = oldDomainRows[0]
        ? mapRequirements(oldDomainRows[0].credentials)
        : [];
      const existingRequirements: CredentialRequirement[] = mapRequirements(
        issue.credentialsRequired,
      );
      const realOverrides: CredentialRequirement[] = existingRequirements.filter(
        (requirement: CredentialRequirement) => {
          const base = oldDomainRequirements.find(
            (item: CredentialRequirement) => item.key === requirement.key,
          );
          return !base || !credentialRequirementsEqual(base, requirement);
        },
      );
      const newDomainRequirements: CredentialRequirement[] = mapRequirements(
        newDomain.credentials,
      );
      const merged: CredentialRequirement[] = mergeCredentialRequirements(
        newDomainRequirements,
        realOverrides,
      );
      const validKeys = new Set(merged.map((item: CredentialRequirement) => item.key));
      const nextDisabled: string[] = asStringArray(issue.credentialsDisabled).filter(
        (key: string) => validKeys.has(key),
      );
      patch.domainKey = newDomain.key;
      patch.requiresApproval = newDomain.highRisk;
      patch.domainChangedAt = now;
      patch.credentialsRequired = realOverrides;
      patch.credentialsDisabled = nextDisabled;
      logs.push({
        action: 'issue_domain_changed',
        detail: `环节域由「${oldDomainName}」改为「${newDomain.name}」（操作人：${ctx.member.name}）`,
        meta: {
          from: issue.domainKey,
          to: newDomain.key,
          fromName: oldDomainName,
          toName: newDomain.name,
          operator: ctx.member.name,
        },
      });
    }

    const hasDependencyInput = Object.prototype.hasOwnProperty.call(
      input,
      'dependsOnIssueId',
    );
    if (hasDependencyInput) {
      const targetId: string | null = input.dependsOnIssueId ?? null;
      const nextDependsOn: string[] = [];
      if (targetId) {
        if (targetId === issue.id) {
          throw new BadRequestException('前置环节不能选择当前环节自己');
        }
        const target = siblings.find((row: IssueRow) => row.id === targetId);
        if (!target) {
          throw new BadRequestException('前置环节不存在或不属于同一条链');
        }
        const visited = new Set<string>();
        const stack: string[] = [target.id];
        while (stack.length > 0) {
          const currentId = stack.pop() as string;
          if (currentId === issue.id) {
            throw new BadRequestException(
              '前置环节不能选择自己或下游环节，否则会形成循环依赖',
            );
          }
          if (visited.has(currentId)) continue;
          visited.add(currentId);
          const row = siblings.find((item: IssueRow) => item.id === currentId);
          if (!row) continue;
          for (const dep of asStringArray(row.dependsOn)) stack.push(dep);
        }
        nextDependsOn.push(target.id);
      }
      const currentDependsOn: string[] = asStringArray(issue.dependsOn);
      if (JSON.stringify(currentDependsOn) !== JSON.stringify(nextDependsOn)) {
        patch.dependsOn = nextDependsOn;
        const hasUnfinished = nextDependsOn.some((depId: string) => {
          const dep = siblings.find((row: IssueRow) => row.id === depId);
          return dep !== undefined && dep.status !== 'done' && dep.status !== 'cancelled';
        });
        if (issue.status === 'pending' || issue.status === 'blocked') {
          patch.blocked = hasUnfinished;
          patch.status = hasUnfinished ? 'blocked' : 'pending';
        }
        const target = targetId
          ? siblings.find((row: IssueRow) => row.id === targetId)
          : undefined;
        logs.push({
          action: 'issue_updated',
          detail: target
            ? `前置环节更新为 ${target.code} ${target.title}`
            : '清除前置环节',
        });
      }
    }

    if (Object.keys(patch).length === 1) {
      return this.getIssueDetail(issueId, ctx);
    }
    await this.db
      .update(issueTable)
      .set(patch)
      .where(eq(issueTable.id, issueId));
    for (const log of logs) {
      await this.logIssue(
        ctx.member.name,
        log.action,
        chain.id,
        issueId,
        log.detail,
        [],
        'human',
        log.meta ?? {},
      );
    }
    return this.getIssueDetail(issueId, ctx);
  }

  async updateCredentialRequirements(
    issueId: string,
    input: UpdateIssueCredentialRequirementsRequest,
    ctx: AuthContext,
  ): Promise<IssueDetailResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    if (!ctx.permissions.canDispatch && !this.auth.isRequesterOf(chain, ctx.member)) {
      throw new ForbiddenException('仅组长、管理员或提单人可编辑环节凭证要求');
    }
    const hasRequirements = Array.isArray(input?.requirements);
    const hasDisabledInput = Array.isArray(input?.disabledCredentialKeys);
    if (!hasRequirements && !hasDisabledInput) {
      throw new BadRequestException('请提供凭证要求或停用项');
    }
    const {
      domainRequirements,
      merged: currentMerged,
      disabledKeys: oldDisabledKeys,
    } = await this.loadEffectiveRequirements(issue);
    const patch: Partial<typeof issueTable.$inferInsert> = { updatedAt: new Date() };
    let overrides: CredentialRequirement[] = mapRequirements(issue.credentialsRequired);
    let nextDisabledKeys: string[] = oldDisabledKeys;

    if (hasRequirements) {
      const rawRequirements: CredentialRequirement[] = input.requirements ?? [];
      if (rawRequirements.length > 30) {
        throw new BadRequestException('环节凭证要求不能超过 30 项');
      }
      const normalized: CredentialRequirement[] = [];
      const seenKeys = new Set<string>();
      for (const item of rawRequirements) {
        const source = CREDENTIAL_SOURCES.find((value) => value === item.source) ?? 'manual';
        const requirement = normalizeCredentialRequirement({
          ...item,
          source,
        });
        if (!/^[a-z][a-z0-9_]{1,63}$/.test(requirement.key)) {
          throw new BadRequestException(
            `凭证 key「${requirement.key}」需为 2-64 位小写字母、数字或下划线，且以字母开头`,
          );
        }
        if (!requirement.name) {
          throw new BadRequestException(`凭证「${requirement.key}」名称不能为空`);
        }
        if (seenKeys.has(requirement.key)) {
          throw new BadRequestException(`凭证 key 重复：${requirement.key}`);
        }
        if ((requirement.requiredItems?.length ?? 0) > 20) {
          throw new BadRequestException(`凭证「${requirement.name}」必填项不能超过 20 项`);
        }
        if ((requirement.acceptance ?? '').length > 500 || (requirement.badExample ?? '').length > 500) {
          throw new BadRequestException(`凭证「${requirement.name}」合格标准或反面例子不能超过 500 字`);
        }
        seenKeys.add(requirement.key);
        normalized.push(requirement);
      }
      overrides = normalized.filter((requirement: CredentialRequirement) => {
        const domainDefault = domainRequirements.find(
          (base: CredentialRequirement) => base.key === requirement.key,
        );
        return !domainDefault || !credentialRequirementsEqual(domainDefault, requirement);
      });
      patch.credentialsRequired = overrides;
    }

    if (hasDisabledInput) {
      const requested: string[] = Array.from(
        new Set(
          (input.disabledCredentialKeys ?? [])
            .map((key: string) => key.trim())
            .filter((key: string) => key.length > 0),
        ),
      );
      const allowedKeys = new Set(
        domainRequirements.map((requirement: CredentialRequirement) => requirement.key),
      );
      const invalid = requested.filter((key: string) => !allowedKeys.has(key));
      if (invalid.length > 0) {
        throw new BadRequestException(`仅可停用继承的域默认凭证：${invalid.join('、')}`);
      }
      nextDisabledKeys = requested;
      patch.credentialsDisabled = nextDisabledKeys;
    }

    await this.db
      .update(issueTable)
      .set(patch)
      .where(eq(issueTable.id, issueId));

    if (hasRequirements) {
      await this.logIssue(
        ctx.member.name,
        'issue_credentials_updated',
        chain.id,
        issueId,
        `凭证要求更新：继承域默认 ${domainRequirements.length} 项，环节追加/覆盖 ${overrides.length} 项`,
      );
    }
    if (hasDisabledInput) {
      const oldSet = new Set(oldDisabledKeys);
      const nextSet = new Set(nextDisabledKeys);
      const added = nextDisabledKeys.filter((key: string) => !oldSet.has(key));
      const removed = oldDisabledKeys.filter((key: string) => !nextSet.has(key));
      for (const key of added) {
        const requirement = domainRequirements.find(
          (item: CredentialRequirement) => item.key === key,
        ) ?? currentMerged.find((item: CredentialRequirement) => item.key === key);
        await this.logIssue(
          ctx.member.name,
          'issue_credential_disabled',
          chain.id,
          issueId,
          `停用继承凭证「${requirement?.name ?? key}」（${key}），门禁按停用后合并结果执行`,
          [],
          'human',
          { key, name: requirement?.name ?? key },
        );
      }
      for (const key of removed) {
        const requirement = domainRequirements.find(
          (item: CredentialRequirement) => item.key === key,
        ) ?? currentMerged.find((item: CredentialRequirement) => item.key === key);
        await this.logIssue(
          ctx.member.name,
          'issue_credential_enabled',
          chain.id,
          issueId,
          `启用继承凭证「${requirement?.name ?? key}」（${key}），恢复按合并结果门禁`,
          [],
          'human',
          { key, name: requirement?.name ?? key },
        );
      }
    }
    return this.getIssueDetail(issueId, ctx);
  }

  private buildScore(candidate: CandidateItem | null, fallbackReason: string): RouteScore {
    if (candidate) return candidate.score;
    return { total: 0, capability: 0, success: 0, capacity: 0, reason: fallbackReason };
  }

  private async assignOne(
    issue: IssueRow,
    chain: ChainRow,
    siblings: IssueRow[],
    dto: AssignIssueRequest,
    ctx: AuthContext,
    reasonPrefix: string,
  ): Promise<{ issue: IssueRow; detail: string; mentions: string[] }> {
    if (!ASSIGNEE_TYPES.includes(dto.assigneeType)) {
      throw new BadRequestException('承接方类型非法');
    }
    const canDispatch = ctx.permissions.canDispatch || this.auth.isRequesterOf(chain, ctx.member);
    if (!canDispatch) throw new ForbiddenException('仅组长、管理员或提单人可指派环节');
    const reassign: boolean = issue.status === 'in_progress';
    if (issue.status !== 'pending' && !reassign) {
      throw new BadRequestException(`环节 ${issue.code} 当前状态为「${ISSUE_STATUS_LABELS[issue.status as keyof typeof ISSUE_STATUS_LABELS] ?? issue.status}」，仅待分派或执行中环节可指派/改派`);
    }
    const domainRows = await this.db
      .select()
      .from(domainConfigTable)
      .where(eq(domainConfigTable.key, issue.domainKey))
      .limit(1);
    if (domainRows.length === 0) throw new BadRequestException('环节所属域不存在');
    const domain = domainRows[0];
    const engine = await this.settings.getEngine();
    const approveAction = `approve:${domain.key}`;

    let assigneeAgentId: string | null = null;
    let assigneeMemberId: string | null = null;
    let deciderMemberId: string | null = null;
    let primaryCandidate: CandidateItem | null = null;
    let deciderName = '';
    let assigneeName = '';
    let assignedCrossDomain = false;

    const loadAgent = async (
      id: string | undefined,
    ): Promise<{ agent: AgentRow; crossDomain: boolean }> => {
      if (!id) throw new BadRequestException('请选择智能体');
      const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, id)).limit(1);
      if (rows.length === 0) throw new BadRequestException('所选智能体不存在');
      const agent = rows[0];
      const crossDomain = !asStringArray(agent.domains).includes(domain.key);
      if (crossDomain && ctx.member.role !== 'admin') {
        throw new BadRequestException(`智能体「${agent.name}」不覆盖域「${domain.name}」`);
      }
      const computed = mapAgent(agent);
      const agentTags = asStringArray(agent.tags);
      const verifiedDirect = agentTags.includes('三验通过');
      if (agentTags.includes('未验证')) {
        throw new BadRequestException(`智能体「${agent.name}」未通过三验，仅登记未验证，不可派活`);
      }
      if (computed.hardGate) {
        throw new BadRequestException(`智能体「${agent.name}」未过硬闸：${computed.hardGate}`);
      }
      if (agent.status !== 'listed') {
        throw new BadRequestException(`智能体「${agent.name}」未上架，不可承接`);
      }
      if (
        !verifiedDirect &&
        (computed.admissionScore === null || computed.admissionScore < engine.admissionThreshold)
      ) {
        throw new BadRequestException(
          `智能体「${agent.name}」准入分 ${computed.admissionScore ?? '—'} 低于阈值 ${engine.admissionThreshold}`,
        );
      }
      return { agent, crossDomain };
    };

    if (dto.assigneeType === 'agent') {
      if (domain.highRisk) {
        throw new BadRequestException('高风险环节需人机协同，由具备授权的人员拍板');
      }
      const loaded = await loadAgent(dto.agentId);
      const agent = loaded.agent;
      assignedCrossDomain = loaded.crossDomain;
      assigneeAgentId = agent.id;
      assigneeName = agent.name;
      primaryCandidate = await this.routes.getCandidateFor(
        domain.key,
        'agent',
        agent.id,
        loaded.crossDomain,
      );
    } else if (dto.assigneeType === 'human') {
      if (!dto.memberId) throw new BadRequestException('请选择成员');
      const rows = await this.db.select().from(memberTable).where(eq(memberTable.id, dto.memberId)).limit(1);
      if (rows.length === 0) throw new BadRequestException('所选成员不存在');
      const member = rows[0];
      if (!asStringArray(member.domains).includes(domain.key)) {
        throw new BadRequestException(`成员「${member.name}」不具备域「${domain.name}」画像`);
      }
      const active = await this.db
        .select({ id: issueTable.id })
        .from(issueTable)
        .where(
          and(
            eq(issueTable.assigneeMemberId, member.id),
            inArray(issueTable.status, ['in_progress', 'waiting_approval', 'waiting_acceptance', 'rework', 'rejected']),
          ),
        );
      if (active.length >= member.capacity) {
        throw new BadRequestException(`成员「${member.name}」负荷已满（${active.length}/${member.capacity}）`);
      }
      if (domain.highRisk && !asStringArray(member.authorizedActions).includes(approveAction)) {
        throw new BadRequestException(`成员「${member.name}」缺少 ${approveAction} 授权，高风险环节需人机协同`);
      }
      assigneeMemberId = member.id;
      assigneeName = member.name;
      primaryCandidate = await this.routes.getCandidateFor(domain.key, 'human', member.id);
    } else {
      const loaded = await loadAgent(dto.agentId);
      const agent = loaded.agent;
      assignedCrossDomain = loaded.crossDomain;
      if (!dto.deciderMemberId) throw new BadRequestException('人机协同需指定拍板人');
      const rows = await this.db
        .select()
        .from(memberTable)
        .where(eq(memberTable.id, dto.deciderMemberId))
        .limit(1);
      if (rows.length === 0) throw new BadRequestException('拍板人不存在');
      const decider = rows[0];
      if (!asStringArray(decider.authorizedActions).includes(approveAction)) {
        throw new BadRequestException(`拍板人「${decider.name}」缺少 ${approveAction} 授权`);
      }
      assigneeAgentId = agent.id;
      deciderMemberId = decider.id;
      deciderName = decider.name;
      assigneeName = `${agent.name} × ${decider.name} 拍板`;
      primaryCandidate = await this.routes.getCandidateFor(
        domain.key,
        'agent',
        agent.id,
        loaded.crossDomain,
      );
    }

    const now = new Date();
    const score = this.buildScore(
      primaryCandidate,
      `${ASSIGNEE_TYPE_LABELS[dto.assigneeType]}指派：人工指定 ${assigneeName}`,
    );
    const reasonText = [dto.reason?.trim(), primaryCandidate?.score.reason]
      .filter((t): t is string => !!t)
      .join('；');
    const finalScore: RouteScore = { ...score, reason: reasonText || score.reason };
    const updated = await this.db
      .update(issueTable)
      .set({
        assigneeType: dto.assigneeType,
        assigneeAgentId,
        assigneeMemberId,
        deciderMemberId,
        routeScore: finalScore,
        status: 'in_progress',
        startedAt: now,
        rejectionReason: '',
        updatedAt: now,
      })
      .where(eq(issueTable.id, issue.id))
      .returning();
    const mentions = [assigneeMemberId, deciderMemberId].filter((v): v is string => !!v);
    const crossDomainNote = assignedCrossDomain
      ? `；跨域指派（该 agent 未声明覆盖域「${domain.name}」）`
      : '';
    const detail = assignedCrossDomain
      ? `跨域指派：${reasonPrefix}${issue.code} ${reassign ? '改派给' : '指派给'} ${assigneeName}（${ASSIGNEE_TYPE_LABELS[dto.assigneeType]}，得分 ${finalScore.total}）${crossDomainNote}`
      : `${reasonPrefix}${issue.code} ${reassign ? '改派给' : '指派给'} ${assigneeName}（${ASSIGNEE_TYPE_LABELS[dto.assigneeType]}，得分 ${finalScore.total}）：${finalScore.reason}`;
    const candidateRes = await this.routes.getCandidates(domain.key, assignedCrossDomain);
    const routingCandidates = candidateRes.candidates.map((c) => ({
      kind: c.kind,
      id: c.id,
      name: c.name,
      total: c.score.total,
      capability: c.score.capability,
      success: c.score.success,
      capacity: c.score.capacity,
      eligible: c.eligible,
      recommendedAction: c.recommendedAction,
      blockers: c.blockers,
      reason: c.score.reason,
      crossDomain: c.crossDomain ?? false,
    }));
    const assignAction = assignedCrossDomain
      ? 'issue_cross_domain_assigned'
      : reassign
        ? 'issue_reassigned'
        : 'issue_assigned';
    await this.logIssue(ctx.member.name, assignAction, chain.id, issue.id, detail, mentions, 'human', {
      assigneeType: dto.assigneeType,
      agentId: assigneeAgentId,
      memberId: assigneeMemberId,
      deciderId: deciderMemberId,
      crossDomain: assignedCrossDomain,
      issueDomainKey: domain.key,
      issueDomainName: domain.name,
      score: finalScore,
      chosen: {
        kind: dto.assigneeType,
        name: assigneeName,
        total: finalScore.total,
        capability: finalScore.capability,
        success: finalScore.success,
        capacity: finalScore.capacity,
        reason: finalScore.reason,
      },
      candidates: routingCandidates,
    });
    return { issue: updated[0], detail, mentions };
  }

  async assignIssue(issueId: string, dto: AssignIssueRequest, ctx: AuthContext): Promise<IssueDetailResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    await this.assignOne(issue, chain, siblings, dto, ctx, issue.status === 'in_progress' ? '改派：' : '指派：');
    return this.getIssueDetail(issueId, ctx);
  }

  /** 手动触发：让承接该环节的智能体真跑一次，把答案当凭证提交并过门禁。 */
  async runAgentOnIssue(
    issueId: string,
    ctx: AuthContext,
  ): Promise<SubmitResult & { run: { agent: string; key: string; elapsedMs: number } }> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    if (ctx.member.role !== 'admin' && ctx.member.role !== 'leader' && !ctx.permissions.canDispatch) {
      throw new ForbiddenException('仅组长或管理员可让智能体执行');
    }
    if (issue.assigneeType !== 'agent' || !issue.assigneeAgentId) {
      throw new BadRequestException('该环节未指派给智能体，不能调用');
    }
    const agentRows = await this.db
      .select()
      .from(agentTable)
      .where(eq(agentTable.id, issue.assigneeAgentId))
      .limit(1);
    if (agentRows.length === 0) throw new NotFoundException('承接智能体不存在');
    const agent = agentRows[0];
    const match = /hub\.py\s+(\S+)/.exec(agent.entryCmd ?? '');
    if (!match) throw new BadRequestException('该智能体没有配置 hub.py 入口，无法调用');
    const agentKey = match[1];

    const { effective: required } = await this.loadEffectiveRequirements(issue);
    const lines = [issue.title, issue.description ?? ''];
    if (required.length > 0) {
      lines.push(`请交付凭证：${required.map((r) => String(r.name ?? r.key)).join('、')}`);
    }
    const question = lines.filter((v) => v && v.trim()).join('\n');

    const pastMemories = await this.db
      .select()
      .from(agentMemoryTable)
      .where(eq(agentMemoryTable.agentId, agent.id))
      .orderBy(desc(agentMemoryTable.createdAt))
      .limit(6);
    const memoryText = pastMemories
      .filter((m) => m.kind === 'memory' && m.sourceIssueId !== issue.id)
      .slice(0, 3)
      .map((m) => `${m.title}：${m.content.slice(0, 120)}`)
      .join('；');

    const run = await this.runner.invoke(agentKey, question, 300_000, memoryText);
    const seconds = (run.elapsed_ms / 1000).toFixed(1);
    await this.logIssue(
      agent.name,
      'agent_run',
      chain.id,
      issue.id,
      run.ok ? `智能体「${agent.name}」执行完成（${seconds}s）` : `智能体「${agent.name}」执行失败：${String(run.error ?? '').slice(0, 200)}`,
      [],
      'agent',
      { agentKey, ok: run.ok, elapsedMs: run.elapsed_ms, meta: run.meta ?? {} },
    );
    if (!run.ok) throw new BadRequestException(`智能体执行失败：${String(run.error ?? '').slice(0, 200)}`);

    const answer = (run.answer ?? '').trim();
    await this.db.insert(agentMemoryTable).values({
      agentId: agent.id,
      kind: 'memory',
      title: `完成环节：${issue.title}`.slice(0, 200),
      content: answer.slice(0, 800),
      sourceIssueId: issue.id,
    });
    await this.db
      .update(agentTable)
      .set({ runs: (agent.runs ?? 0) + 1 })
      .where(eq(agentTable.id, agent.id));
    const credentials = required.map((r) => ({ key: String(r.key), value: answer }));
    const result = await this.submitIssue(issueId, { credentials }, ctx, {
      name: agent.name,
      actorType: 'agent',
    });
    return { ...result, run: { agent: agent.name, key: agentKey, elapsedMs: run.elapsed_ms } };
  }

  /** 人工验收：智能体交完凭证后，组长/管理员点通过或退回。 */
  async acceptIssue(
    issueId: string,
    action: 'accept' | 'reject',
    comment: string,
    ctx: AuthContext,
  ): Promise<SubmitResult> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    if (ctx.member.role !== 'admin' && ctx.member.role !== 'leader') {
      throw new ForbiddenException('仅组长或管理员可验收');
    }
    if (issue.status !== 'waiting_acceptance') {
      throw new BadRequestException('当前状态不是待验收');
    }
    const now = new Date();
    const reason = (comment ?? '').trim();
    if (action === 'reject') {
      if (!reason) throw new BadRequestException('退回必须写明原因');
      await this.db
        .update(issueTable)
        .set({ status: 'rework', rejectionReason: reason, completedAt: null, updatedAt: now })
        .where(eq(issueTable.id, issue.id));
      await this.logIssue(ctx.member.name, 'issue_rejected', chain.id, issue.id, `验收退回：${reason}`);
      return { ok: false, status: 'rework', message: `已退回：${reason}` };
    }
    const credentials = Array.isArray(issue.credentials)
      ? (issue.credentials as unknown as CredentialValue[])
      : [];
    await this.markDone(issue.id, chain.id, now, credentials);
    await this.logIssue(ctx.member.name, 'issue_accepted', chain.id, issue.id, '验收通过并收口');
    const handoff = await this.afterIssueDone(chain.id, issue, ctx.member.name);
    return {
      ok: true,
      status: 'done',
      message: `验收通过，已收口${handoff.length > 0 ? `；解锁下游：${handoff.join('、')}` : ''}`,
    };
  }

  async submitIssue(
    issueId: string,
    input: SubmitCredentialsInput,
    ctx: AuthContext,
    actor?: { name: string; actorType: 'human' | 'agent' },
  ): Promise<SubmitResult> {
    const actorName = actor?.name ?? ctx.member.name;
    const actorType = actor?.actorType ?? 'human';
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    const isAssignee =
      ctx.member.id === issue.assigneeMemberId || ctx.member.id === issue.deciderMemberId;
    const isAgentTask = issue.assigneeType === 'agent';
    const allowed =
      ctx.member.role === 'admin' ||
      isAssignee ||
      (isAgentTask && ctx.permissions.canDispatch) ||
      (ctx.member.role === 'leader' && isAgentTask);
    if (!allowed) {
      throw new ForbiddenException(isAgentTask ? '该环节由智能体承接，仅组长或管理员可代为提交凭证' : '仅承接人或拍板人可提交凭证');
    }
    if (!['in_progress', 'rejected', 'rework'].includes(issue.status)) {
      throw new BadRequestException(`当前状态「${ISSUE_STATUS_LABELS[issue.status as keyof typeof ISSUE_STATUS_LABELS] ?? issue.status}」不可提交凭证`);
    }
    if (!issue.assigneeType) {
      throw new BadRequestException('环节尚未指派承接方，不能提交凭证');
    }
    const { effective: required } = await this.loadEffectiveRequirements(issue);
    const existing = Array.isArray(issue.credentials)
      ? (issue.credentials as Array<Record<string, unknown>>)
      : [];
    const merged = new Map<string, CredentialValue>();
    for (const raw of existing) {
      if (typeof raw.key !== 'string') continue;
      merged.set(raw.key, {
        key: raw.key,
        name: typeof raw.name === 'string' ? raw.name : raw.key,
        value: typeof raw.value === 'string' ? raw.value : '',
        link: typeof raw.link === 'string' ? raw.link : '',
        source: typeof raw.source === 'string' ? (raw.source as CredentialValue['source']) : 'manual',
        submittedAt: typeof raw.submittedAt === 'string' ? raw.submittedAt : '',
        submittedBy: typeof raw.submittedBy === 'string' ? raw.submittedBy : '',
      });
    }
    const incoming = Array.isArray(input.credentials) ? input.credentials : [];
    const reqMap = new Map(required.map((r) => [String(r.key), r]));
    for (const item of incoming) {
      const req = reqMap.get(item.key);
      if (!req) continue;
      const value = (item.value ?? '').trim();
      const link = (item.link ?? '').trim();
      if (!value && !link) continue;
      merged.set(item.key, {
        key: item.key,
        name: typeof req.name === 'string' ? req.name : item.key,
        value,
        link,
        source:
          typeof req.source === 'string' ? (req.source as CredentialValue['source']) : 'manual',
        submittedAt: new Date().toISOString(),
        submittedBy: actorName,
      });
    }
    const missingNames: string[] = [];
    const missingDetails: string[] = [];
    for (const req of required) {
      const key = String(req.key);
      const name = typeof req.name === 'string' ? req.name : key;
      const got = merged.get(key);
      const validation = validateCredentialValue(
        {
          key,
          name,
          hint: typeof req.hint === 'string' ? req.hint : '',
        },
        got?.value ?? '',
        got?.link ?? '',
      );
      if (!validation.ok) {
        missingNames.push(name);
        missingDetails.push(`${name}（${validation.reason}）`);
      }
    }
    const stored = required
      .map((r) => merged.get(String(r.key)))
      .filter((v): v is CredentialValue => !!v);
    const now = new Date();

    if (missingNames.length > 0) {
      await this.db
        .update(issueTable)
        .set({
          credentials: stored,
          status: 'rejected',
          rejectionReason: `${CREDENTIAL_MISSING_PREFIX}${missingDetails.join('、')}`,
          approvalLevel: 0,
          completedAt: null,
          updatedAt: now,
        })
        .where(eq(issueTable.id, issue.id));
      await this.logIssue(
        actorName,
        'issue_rejected',
        chain.id,
        issue.id,
        `凭证门禁退回：缺少或不合格 ${missingDetails.join('；')}`,
        [issue.assigneeMemberId, issue.deciderMemberId].filter((v): v is string => !!v),
        'human',
        { missing: missingNames },
      );
      return {
        ok: false,
        status: 'rejected',
        message: `缺少或不合格凭证：${missingDetails.join('；')}，已自动退回`,
        missing: missingNames,
      };
    }

    if (actorType === 'agent') {
      // 智能体交的活要人验收：先挂待验收，等组长/管理员点通过
      await this.db
        .update(issueTable)
        .set({
          credentials: stored,
          status: 'waiting_acceptance',
          rejectionReason: '',
          updatedAt: now,
        })
        .where(eq(issueTable.id, issue.id));
      await this.logIssue(
        actorName,
        'issue_submitted',
        chain.id,
        issue.id,
        '智能体已交凭证，等待人工验收',
        [],
        'agent',
      );
      return { ok: true, status: 'waiting_acceptance', message: '凭证齐全，等待人工验收' };
    }

    if (issue.requiresApproval) {
      await this.db
        .update(issueTable)
        .set({
          credentials: stored,
          status: 'waiting_approval',
          approvalLevel: 1,
          rejectionReason: '',
          updatedAt: now,
        })
        .where(eq(issueTable.id, issue.id));
      await this.db.insert(approvalTable).values({
        issueId: issue.id,
        chainId: chain.id,
        level: 'leader',
        status: 'pending',
      });
      await this.logIssue(actorName, 'issue_submitted', chain.id, issue.id, '凭证齐全，进入审批队列（组长级）', [], actorType);
      return { ok: true, status: 'waiting_approval', message: '凭证齐全，已提交审批（组长级）' };
    }

    await this.markDone(issue.id, chain.id, now, stored);
    await this.logIssue(actorName, 'issue_done', chain.id, issue.id, '凭证齐全，验收通过并收口', [], actorType);
    const handoff = await this.afterIssueDone(chain.id, issue, actorName);
    return {
      ok: true,
      status: 'done',
      message: `凭证齐全，已收口${handoff.length > 0 ? `；解锁下游：${handoff.join('、')}` : ''}`,
    };
  }

  private async markDone(
    issueId: string,
    chainId: string,
    now: Date,
    credentials?: CredentialValue[],
  ): Promise<void> {
    await this.db
      .update(issueTable)
      .set({
        status: 'done',
        completedAt: now,
        rejectionReason: '',
        approvalLevel: 0,
        ...(credentials ? { credentials } : {}),
        updatedAt: now,
      })
      .where(eq(issueTable.id, issueId));
    void chainId;
  }

  private async afterIssueDone(
    chainId: string,
    doneIssue: IssueRow,
    actorName: string,
  ): Promise<string[]> {
    const unlocked = await this.chains.unlockDownstream(chainId);
    if (unlocked.length > 0) {
      const all = await this.db
        .select()
        .from(issueTable)
        .where(eq(issueTable.chainId, chainId))
        .orderBy(issueTable.seq);
      for (const row of all) {
        if (!unlocked.includes(row.code)) continue;
        if (row.status !== 'pending' || row.assigneeType) continue;
        const candidates = await this.routes.getCandidates(row.domainKey);
        const pick = candidates.topPick ?? candidates.hybrid;
        if (!pick) continue;
        const type = pick.recommendedAction === 'hybrid' ? 'hybrid' : pick.kind;
        const agentId = pick.kind === 'agent' ? pick.id : pick.hybridDecider ? undefined : undefined;
        const memberId = pick.kind === 'human' ? pick.id : undefined;
        const deciderId = pick.recommendedAction === 'hybrid' ? pick.hybridDecider?.memberId : undefined;
        let resolvedAgentId = agentId ?? null;
        if (type === 'hybrid' && !resolvedAgentId) {
          const candidateForDecider = candidates.candidates.find(
            (c) => c.kind === 'agent' && c.recommendedAction === 'hybrid',
          );
          resolvedAgentId = candidateForDecider?.id ?? null;
        }
        if (type === 'hybrid' && (!resolvedAgentId || !deciderId)) continue;
        const now = new Date();
        const score: RouteScore = {
          ...pick.score,
          reason: `${pick.score.reason}（状态交接自动指派）`,
        };
        await this.db
          .update(issueTable)
          .set({
            assigneeType: type,
            assigneeAgentId: resolvedAgentId,
            assigneeMemberId: memberId ?? null,
            deciderMemberId: deciderId ?? null,
            routeScore: score,
            status: 'in_progress',
            startedAt: now,
            updatedAt: now,
          })
          .where(eq(issueTable.id, row.id));
        const label =
          type === 'hybrid'
            ? `${pick.name} × ${pick.hybridDecider?.name ?? ''} 拍板`
            : pick.name;
        await this.logIssue(
          '系统',
          'issue_handoff',
          chainId,
          row.id,
          `状态交接：${doneIssue.code} 收口解锁 ${row.code}，自动交接给 ${label}（${type === 'hybrid' ? '人机协同' : '直接承接'}，得分 ${score.total}）`,
          [memberId, deciderId].filter((v): v is string => !!v),
          'system',
          {
            score,
            chosen: {
              kind: type,
              name: label,
              total: score.total,
              capability: score.capability,
              success: score.success,
              capacity: score.capacity,
              reason: score.reason,
            },
            candidates: candidates.candidates.map((c) => ({
              kind: c.kind,
              id: c.id,
              name: c.name,
              total: c.score.total,
              capability: c.score.capability,
              success: c.score.success,
              capacity: c.score.capacity,
              eligible: c.eligible,
              recommendedAction: c.recommendedAction,
              blockers: c.blockers,
              reason: c.score.reason,
            })),
          },
        );
      }
    }
    await this.chains.syncChainDelivery(chainId, actorName);
    return unlocked;
  }

  async approveIssue(
    issueId: string,
    input: ApproveIssueInput,
    ctx: AuthContext,
  ): Promise<IssueDetailResponse> {
    const { issue, chain, siblings } = await this.requireIssue(issueId);
    if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
      throw new ForbiddenException('无权查看该环节');
    }
    if (!ctx.permissions.canApprove) throw new ForbiddenException('仅组长或管理员可审批');
    if (input.action !== 'approve' && input.action !== 'reject') {
      throw new BadRequestException('审批动作非法');
    }
    if (issue.status !== 'waiting_approval' || !issue.requiresApproval) {
      throw new BadRequestException('该环节当前不在审批中');
    }
    const level: 'leader' | 'admin' = issue.approvalLevel === 2 ? 'admin' : 'leader';
    if (level === 'admin' && ctx.member.role !== 'admin') {
      throw new ForbiddenException('管理员级审批仅管理员可操作');
    }
    if (level === 'leader' && ctx.member.role !== 'leader' && ctx.member.role !== 'admin') {
      throw new ForbiddenException('仅组长或管理员可审批');
    }
    const comment = (input.comment ?? '').trim();
    if (input.action === 'reject' && !comment) {
      throw new BadRequestException('驳回必须填写意见');
    }
    const pending = await this.db
      .select()
      .from(approvalTable)
      .where(and(eq(approvalTable.issueId, issueId), eq(approvalTable.status, 'pending')))
      .orderBy(asc(approvalTable.createdAt));
    const target = pending.find((a) => a.level === level) ?? pending[0];
    const now = new Date();
    if (target) {
      await this.db
        .update(approvalTable)
        .set({
          status: input.action === 'reject' ? 'rejected' : 'approved',
          approverMemberId: ctx.member.id,
          comment,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(approvalTable.id, target.id));
    } else {
      await this.db.insert(approvalTable).values({
        issueId,
        chainId: chain.id,
        level,
        status: input.action === 'reject' ? 'rejected' : 'approved',
        approverMemberId: ctx.member.id,
        comment,
        decidedAt: now,
      });
    }

    if (input.action === 'reject') {
      await this.db
        .update(issueTable)
        .set({
          status: 'rejected',
          approvalLevel: 0,
          rejectionReason: `${APPROVAL_REJECT_PREFIX}${comment}`,
          updatedAt: now,
        })
        .where(eq(issueTable.id, issueId));
      await this.logIssue(
        ctx.member.name,
        'issue_approval_rejected',
        chain.id,
        issueId,
        `${APPROVAL_LEVEL_LABELS[level]}驳回：${comment}`,
        [issue.assigneeMemberId, issue.deciderMemberId].filter((v): v is string => !!v),
      );
      await this.chains.bumpAutomation(
        'approval_writeback',
        `${issue.code} 被${APPROVAL_LEVEL_LABELS[level]}驳回，链保持进行中并回写退回状态`,
        chain.id,
      );
      return this.getIssueDetail(issueId, ctx);
    }

    if (level === 'leader') {
      await this.db
        .update(issueTable)
        .set({ approvalLevel: 2, updatedAt: now })
        .where(eq(issueTable.id, issueId));
      await this.db.insert(approvalTable).values({
        issueId,
        chainId: chain.id,
        level: 'admin',
        status: 'pending',
      });
      await this.logIssue(
        ctx.member.name,
        'issue_approval_passed',
        chain.id,
        issueId,
        `组长级通过：${comment || '无意见'}；转管理员级审批`,
      );
      await this.chains.bumpAutomation(
        'approval_writeback',
        `${issue.code} 组长级通过，转管理员级`,
        chain.id,
      );
      return this.getIssueDetail(issueId, ctx);
    }

    await this.markDone(issueId, chain.id, now);
    await this.logIssue(
      ctx.member.name,
      'issue_approval_passed',
      chain.id,
      issueId,
      `管理员级通过：${comment || '无意见'}，环节收口`,
    );
    await this.chains.bumpAutomation(
      'approval_writeback',
      `${issue.code} 管理员级通过，回写链状态`,
      chain.id,
    );
    await this.afterIssueDone(chain.id, issue, ctx.member.name);
    return this.getIssueDetail(issueId, ctx);
  }

  async batchAssign(
    issueIds: string[],
    dto: AssignIssueRequest,
    ctx: AuthContext,
  ): Promise<IssueBatchResult[]> {
    const ids = Array.from(new Set(issueIds ?? [])).filter(Boolean);
    if (ids.length === 0) throw new BadRequestException('请选择至少一个环节');
    const rows = await this.db.select().from(issueTable).where(inArray(issueTable.id, ids));
    const codeMap = new Map(rows.map((r) => [r.id, r.code]));
    const results: IssueBatchResult[] = [];
    for (const id of ids) {
      try {
        const { issue, chain, siblings } = await this.requireIssue(id);
        if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
          throw new ForbiddenException('无权操作该环节');
        }
        await this.assignOne(issue, chain, siblings, dto, ctx, '批量派单：');
        results.push({ issueId: id, code: issue.code, ok: true, message: '已指派' });
      } catch (error) {
        const message = error instanceof Error ? error.message : '指派失败';
        if (error instanceof NotFoundException) throw error;
        results.push({ issueId: id, code: codeMap.get(id) ?? '', ok: false, message });
      }
    }
    return results;
  }

  async batchStatus(input: BatchStatusInput, ctx: AuthContext): Promise<IssueBatchResult[]> {
    const ids = Array.from(new Set(input.issueIds ?? [])).filter(Boolean);
    if (ids.length === 0) throw new BadRequestException('请选择至少一个环节');
    if (input.action !== 'reset' && input.action !== 'cancel') {
      throw new BadRequestException('批量状态操作非法');
    }
    const results: IssueBatchResult[] = [];
    for (const id of ids) {
      try {
        const { issue, chain, siblings } = await this.requireIssue(id);
        if (!this.auth.canViewChain(chain, siblings, ctx.member)) {
          throw new ForbiddenException('无权操作该环节');
        }
        if (!ctx.permissions.canDispatch && !this.auth.isRequesterOf(chain, ctx.member)) {
          throw new ForbiddenException('仅组长、管理员或提单人可退回待分派');
        }
        if (['done', 'cancelled'].includes(issue.status)) {
          throw new ConflictException(`环节已${issue.status === 'done' ? '收口' : '作废'}，不可变更`);
        }
        const now = new Date();
        if (input.action === 'cancel') {
          await this.db
            .update(issueTable)
            .set({
              status: 'cancelled',
              approvalLevel: 0,
              rejectionReason: '批量作废',
              completedAt: now,
              updatedAt: now,
            })
            .where(eq(issueTable.id, id));
          await this.db
            .update(approvalTable)
            .set({ status: 'rejected', comment: '环节已批量作废，审批终止', decidedAt: now, updatedAt: now })
            .where(and(eq(approvalTable.issueId, id), eq(approvalTable.status, 'pending')));
          await this.logIssue(ctx.member.name, 'issue_cancelled', chain.id, id, `批量操作：${issue.code} 已作废`);
          results.push({ issueId: id, code: issue.code, ok: true, message: '已作废' });
          continue;
        }
        await this.db
          .update(issueTable)
          .set({
            status: 'pending',
            assigneeType: null,
            assigneeAgentId: null,
            assigneeMemberId: null,
            deciderMemberId: null,
            routeScore: null,
            startedAt: null,
            completedAt: null,
            rejectionReason: '',
            approvalLevel: 0,
            updatedAt: now,
          })
          .where(eq(issueTable.id, id));
        await this.db
          .update(approvalTable)
          .set({ status: 'rejected', comment: '批量退回待分派，审批终止', decidedAt: now, updatedAt: now })
          .where(and(eq(approvalTable.issueId, id), eq(approvalTable.status, 'pending')));
        await this.logIssue(
          ctx.member.name,
          'issue_reset',
          chain.id,
          id,
          `批量操作：${issue.code} 退回待分派，清空承接方`,
        );
        results.push({ issueId: id, code: issue.code, ok: true, message: '已退回待分派' });
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        const message = error instanceof Error ? error.message : '操作失败';
        results.push({ issueId: id, code: '', ok: false, message });
      }
    }
    return results;
  }

  async pendingForApprover(chainId: string, issueId: string): Promise<boolean> {
    const rows = await this.db
      .select()
      .from(approvalTable)
      .where(and(eq(approvalTable.issueId, issueId), eq(approvalTable.status, 'pending')))
      .limit(1);
    void chainId;
    return rows.length > 0;
  }

  async listMyAssigned(memberId: string): Promise<IssueRow[]> {
    return this.db
      .select()
      .from(issueTable)
      .where(eq(issueTable.assigneeMemberId, memberId));
  }

  async listUnassigned(): Promise<IssueRow[]> {
    return this.db
      .select()
      .from(issueTable)
      .where(isNull(issueTable.assigneeType));
  }

  static credentialSourceLabel(source: string): string {
    return CREDENTIAL_SOURCE_LABELS[source as keyof typeof CREDENTIAL_SOURCE_LABELS] ?? '人工上传';
  }
}

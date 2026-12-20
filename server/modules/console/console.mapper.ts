import type {
  ActivityInfo,
  AgentInfo,
  ApprovalInfo,
  ChainInfo,
  CredentialRequirement,
  CredentialValue,
  DomainInfo,
  EvidenceItem,
  IssueInfo,
  IssueStatus,
  MemberInfo,
  RouteScore,
  SkillInfo,
} from '@shared/api.interface';
import { computeAdmissionBreakdown, evaluateHardGate, isIssueStatus } from '@shared/api.interface';
import { filterDisabledCredentials, mergeCredentialRequirements } from '@shared/credential-guide';
import type { agentTable, approvalTable, domainConfigTable, memberTable, skillTable } from '@server/database/schema';
import { asRecord, asStringArray, toIso } from './console.util';
import type { IssueRow } from './console-auth.service';

export type DomainRow = typeof domainConfigTable.$inferSelect;
export type MemberRow = typeof memberTable.$inferSelect;
export type AgentRow = typeof agentTable.$inferSelect;
export type SkillRow = typeof skillTable.$inferSelect;
export type ApprovalRow = typeof approvalTable.$inferSelect;
export type ActivityRow = {
  id: string;
  chainId: string | null;
  issueId: string | null;
  actorType: string;
  actorName: string;
  action: string;
  detail: string | null;
  meta: unknown;
  mentions: unknown;
  createdAt: Date;
};

export function mapCredentials(value: unknown): CredentialValue[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asRecord(item))
    .filter((rec) => typeof rec.key === 'string')
    .map((rec) => ({
      key: String(rec.key),
      name: typeof rec.name === 'string' ? rec.name : String(rec.key),
      value: typeof rec.value === 'string' ? rec.value : '',
      link: typeof rec.link === 'string' ? rec.link : '',
      source: typeof rec.source === 'string' ? (rec.source as CredentialValue['source']) : undefined,
      submittedAt: typeof rec.submittedAt === 'string' ? rec.submittedAt : '',
      submittedBy: typeof rec.submittedBy === 'string' ? rec.submittedBy : '',
    }));
}

export function mapRequirements(value: unknown): CredentialRequirement[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asRecord(item))
    .filter((rec) => typeof rec.key === 'string')
    .map((rec) => {
      const requirement: CredentialRequirement = {
        key: String(rec.key),
        name: typeof rec.name === 'string' ? rec.name : String(rec.key),
        hint: typeof rec.hint === 'string' ? rec.hint : '',
        source: typeof rec.source === 'string' ? (rec.source as CredentialRequirement['source']) : undefined,
      };
      if (Array.isArray(rec.requiredItems)) {
        requirement.requiredItems = rec.requiredItems
          .map((item) => String(item).trim())
          .filter((item) => item.length > 0);
      }
      if (typeof rec.acceptance === 'string' && rec.acceptance.trim()) {
        requirement.acceptance = rec.acceptance;
      }
      if (typeof rec.badExample === 'string' && rec.badExample.trim()) {
        requirement.badExample = rec.badExample;
      }
      return requirement;
    });
}

export function mapRouteScore(value: unknown): RouteScore | null {
  if (!value || typeof value !== 'object') return null;
  const rec = asRecord(value);
  if (typeof rec.total !== 'number') return null;
  return {
    total: rec.total,
    capability: typeof rec.capability === 'number' ? rec.capability : 0,
    success: typeof rec.success === 'number' ? rec.success : 0,
    capacity: typeof rec.capacity === 'number' ? rec.capacity : 0,
    reason: typeof rec.reason === 'string' ? rec.reason : '',
  };
}

export function mapDomain(
  row: DomainRow,
  boundAgentIds: string[],
  boundMemberIds: string[],
): DomainInfo {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description ?? '',
    highRisk: row.highRisk,
    credentials: mapRequirements(row.credentials),
    slaHours: row.slaHours,
    keywords: asStringArray(row.keywords),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    boundAgentIds,
    boundMemberIds,
  };
}

export function mapMember(row: MemberRow, activeLoad: number): MemberInfo {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    role: (row.role as MemberInfo['role']) ?? 'requester',
    title: row.title ?? '',
    domains: asStringArray(row.domains),
    capacity: row.capacity,
    load: activeLoad,
    cases: row.cases,
    success: row.success,
    authorizedActions: asStringArray(row.authorizedActions),
    isDemo: row.isDemo,
  };
}

export function mapAgent(row: AgentRow): AgentInfo {
  const breakdown = computeAdmissionBreakdown(row.assertions, row.runs, row.nodes);
  const tags = asStringArray(row.tags);
  const verifiedDirect = tags.includes('三验通过');
  const unverified = tags.includes('未验证');
  let gate = evaluateHardGate({
    repoUrl: row.repoUrl ?? '',
    entryCmd: row.entryCmd ?? '',
    assertions: row.assertions,
    runs: row.runs,
    nodes: row.nodes,
    storedReason: row.hardGate,
  });
  if (verifiedDirect) {
    gate = {
      passed: true,
      reason: null,
      checks: [
        { key: 'repo', label: '代码可公开打开', passed: true, reason: '三验通过：仓库可公开访问' },
        { key: 'implementation', label: '包含真实现', passed: true, reason: '三验通过：已核验真实现' },
        {
          key: 'entry',
          label: '有可运行入口',
          passed: true,
          reason: `三验通过：入口 ${row.entryCmd || '已登记'}`,
        },
      ],
    };
  } else if (unverified && gate.passed) {
    gate = {
      passed: false,
      reason: row.hardGate || '未验证：未通过三验，不可派活',
      checks: gate.checks.map((check) =>
        check.key === 'implementation'
          ? { ...check, passed: false, reason: row.hardGate || '未通过三验' }
          : check,
      ),
    };
  }
  return {
    id: row.id,
    name: row.name,
    domains: asStringArray(row.domains),
    tags,
    repoUrl: row.repoUrl ?? '',
    entryCmd: row.entryCmd ?? '',
    assertions: row.assertions,
    runs: row.runs,
    nodes: row.nodes,
    maintainer: row.maintainer ?? '',
    admissionScore: breakdown.total,
    admissionBreakdown: breakdown,
    hardGate: gate.reason,
    hardGatePassed: gate.passed,
    hardGateChecks: gate.checks,
    status: (row.status as AgentInfo['status']) ?? 'unlisted',
    summary: row.summary ?? '',
  };
}

export function mapSkill(row: SkillRow): SkillInfo {
  return {
    id: row.id,
    name: row.name,
    domainKey: row.domainKey ?? '',
    description: row.description ?? '',
    content: row.content ?? '',
    agentIds: asStringArray(row.agentIds),
    version: row.version,
    refCount: row.refCount,
  };
}

export interface IssueMapContext {
  chainCode: string;
  chainTitle: string;
  domainName: string;
  domainCredentials: CredentialRequirement[];
  memberName: (id: string | null) => string;
  agentName: (id: string | null) => string;
}

export function mapIssue(row: IssueRow, ctx: IssueMapContext): IssueInfo {
  const status: IssueStatus = isIssueStatus(row.status) ? row.status : 'pending';
  const type = row.assigneeType as IssueInfo['assigneeType'];
  const disabledCredentials: string[] = asStringArray(row.credentialsDisabled);
  const mergedRequirements: CredentialRequirement[] = mergeCredentialRequirements(
    ctx.domainCredentials,
    mapRequirements(row.credentialsRequired),
  );
  let assigneeLabel = '待分派';
  if (type === 'agent') assigneeLabel = ctx.agentName(row.assigneeAgentId);
  if (type === 'human') assigneeLabel = ctx.memberName(row.assigneeMemberId);
  if (type === 'hybrid') {
    assigneeLabel = `${ctx.agentName(row.assigneeAgentId)} × ${ctx.memberName(row.deciderMemberId)} 拍板`;
  }
  return {
    id: row.id,
    chainId: row.chainId,
    chainCode: ctx.chainCode,
    chainTitle: ctx.chainTitle,
    seq: row.seq,
    code: row.code,
    title: row.title,
    description: row.description ?? '',
    domainKey: row.domainKey,
    domainName: ctx.domainName,
    assigneeType: type ?? '',
    assigneeAgentId: row.assigneeAgentId,
    assigneeMemberId: row.assigneeMemberId,
    deciderMemberId: row.deciderMemberId,
    assigneeLabel: assigneeLabel === '待分派' ? assigneeLabel : assigneeLabel || '待分派',
    status,
    requiresApproval: row.requiresApproval,
    approvalLevel: row.approvalLevel,
    blocked: row.blocked,
    dependsOn: asStringArray(row.dependsOn),
    credentials: mapCredentials(row.credentials),
    credentialsRequired: filterDisabledCredentials(mergedRequirements, disabledCredentials),
    disabledCredentials,
    domainChangedAt: toIso(row.domainChangedAt),
    routeScore: mapRouteScore(row.routeScore),
    rejectionReason: row.rejectionReason ?? '',
    slaDueAt: toIso(row.slaDueAt),
    startedAt: toIso(row.startedAt),
    completedAt: toIso(row.completedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
  };
}

export interface LookupMaps {
  domainName: Map<string, string>;
  domainCredentials: Map<string, CredentialRequirement[]>;
  memberName: Map<string, string>;
  agentName: Map<string, string>;
}

export function mapIssueWithLookup(
  row: IssueRow,
  chain: { code: string; title: string },
  maps: LookupMaps,
): IssueInfo {
  return mapIssue(row, {
    chainCode: chain.code,
    chainTitle: chain.title,
    domainName: maps.domainName.get(row.domainKey) ?? row.domainKey,
    domainCredentials: maps.domainCredentials.get(row.domainKey) ?? [],
    memberName: (id) => (id ? maps.memberName.get(id) ?? '未知成员' : ''),
    agentName: (id) => (id ? maps.agentName.get(id) ?? '未知智能体' : ''),
  });
}

export function mapActivity(row: ActivityRow): ActivityInfo {
  return {
    id: row.id,
    chainId: row.chainId,
    issueId: row.issueId,
    actorType: row.actorType === 'agent' || row.actorType === 'system' ? row.actorType : 'human',
    actorName: row.actorName,
    action: row.action,
    detail: row.detail ?? '',
    mentions: asStringArray(row.mentions),
    meta: asRecord(row.meta),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export function mapApproval(
  row: ApprovalRow,
  issueLookup: { code: string; title: string } | undefined,
  chainCode: string,
  approverName: string,
): ApprovalInfo {
  return {
    id: row.id,
    issueId: row.issueId,
    issueCode: issueLookup?.code ?? '',
    issueTitle: issueLookup?.title ?? '',
    chainId: row.chainId,
    chainCode,
    level: row.level === 'admin' ? 'admin' : 'leader',
    status:
      row.status === 'approved' || row.status === 'rejected' ? row.status : 'pending',
    approverMemberId: row.approverMemberId,
    approverName,
    comment: row.comment ?? '',
    decidedAt: toIso(row.decidedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export function mapEvidence(value: unknown): EvidenceItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const rec = asRecord(item);
    return {
      name: typeof rec.name === 'string' ? rec.name : '',
      url: typeof rec.url === 'string' ? rec.url : '',
      note: typeof rec.note === 'string' ? rec.note : '',
    };
  });
}

export function mapChainBase(
  row: typeof import('@server/database/schema').chainTable.$inferSelect,
  requesterName: string,
  issues: IssueInfo[],
): ChainInfo {
  const done = issues.filter((i) => i.status === 'done').length;
  const sla = row.slaDueAt ? new Date(row.slaDueAt) : null;
  const overdue =
    !!sla &&
    row.status !== 'closed' &&
    row.status !== 'cancelled' &&
    sla.getTime() < Date.now();
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description ?? '',
    requesterId: row.requesterId,
    requesterName,
    status:
      row.status === 'delivered' || row.status === 'closed' || row.status === 'cancelled'
        ? row.status
        : 'active',
    source: row.source,
    slaDueAt: toIso(row.slaDueAt),
    deliveredAt: toIso(row.deliveredAt),
    acceptedAt: toIso(row.acceptedAt),
    closedAt: toIso(row.closedAt),
    conclusion: row.conclusion ?? '',
    evidence: mapEvidence(row.evidence),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    issues,
    progress: { done, total: issues.length },
    overdue,
  };
}

/* 前后端共享的类型写在这里 */
import type { AdmissionBreakdown, HardGateCheck } from './scoring';
export type { AdmissionBreakdown, AdmissionDimension, HardGateCheck, HardGateEvaluation } from './scoring';
export { computeAdmissionBreakdown, evaluateHardGate } from './scoring';

export const MEMBER_ROLES = ['requester', 'engineer', 'leader', 'admin'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const isMemberRole = (v: string): v is MemberRole =>
  (MEMBER_ROLES as readonly string[]).includes(v);
export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  requester: '提单人',
  engineer: '工程师',
  leader: '组长',
  admin: '管理员',
};

export const ISSUE_STATUSES = [
  'pending',
  'blocked',
  'in_progress',
  'waiting_approval',
  'waiting_acceptance',
  'rejected',
  'rework',
  'done',
  'cancelled',
] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const isIssueStatus = (v: string): v is IssueStatus =>
  (ISSUE_STATUSES as readonly string[]).includes(v);
export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  pending: '待分派',
  blocked: '被前置卡住',
  in_progress: '执行中',
  waiting_approval: '待审批',
  waiting_acceptance: '待验收',
  rejected: '退回',
  rework: '返工中',
  done: '已收口',
  cancelled: '已作废',
};

export const BOARD_COLUMNS: IssueStatus[] = [
  'pending',
  'blocked',
  'in_progress',
  'waiting_approval',
  'waiting_acceptance',
  'rejected',
  'rework',
  'done',
];

export const CHAIN_STATUSES = ['active', 'delivered', 'closed', 'cancelled'] as const;
export type ChainStatus = (typeof CHAIN_STATUSES)[number];
export const CHAIN_STATUS_LABELS: Record<ChainStatus, string> = {
  active: '进行中',
  delivered: '待签收',
  closed: '已收口',
  cancelled: '已作废',
};

export const ASSIGNEE_TYPES = ['agent', 'human', 'hybrid'] as const;
export type AssigneeType = (typeof ASSIGNEE_TYPES)[number];
export const ASSIGNEE_TYPE_LABELS: Record<AssigneeType, string> = {
  agent: '智能体',
  human: '人工',
  hybrid: '人机协同',
};

export const AGENT_STATUSES = ['listed', 'unlisted', 'blocked'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  listed: '已上架',
  unlisted: '未上架',
  blocked: '硬闸未过',
};

export const APPROVAL_LEVELS = ['leader', 'admin'] as const;
export type ApprovalLevel = (typeof APPROVAL_LEVELS)[number];
export const APPROVAL_LEVEL_LABELS: Record<ApprovalLevel, string> = {
  leader: '组长审批',
  admin: '管理员审批',
};

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export interface MemberInfo {
  id: string;
  userId: string | null;
  name: string;
  role: MemberRole;
  title: string;
  domains: string[];
  capacity: number;
  load: number;
  cases: number;
  success: number;
  authorizedActions: string[];
  isDemo: boolean;
}

export interface AgentInfo {
  id: string;
  name: string;
  domains: string[];
  tags: string[];
  repoUrl: string;
  entryCmd: string;
  assertions: number | null;
  runs: number | null;
  nodes: number | null;
  maintainer: string;
  admissionScore: number | null;
  admissionBreakdown: AdmissionBreakdown;
  hardGate: string | null;
  hardGatePassed: boolean;
  hardGateChecks: HardGateCheck[];
  status: AgentStatus;
  summary: string;
}

export interface SkillInfo {
  id: string;
  name: string;
  domainKey: string;
  description: string;
  content: string;
  agentIds: string[];
  version: number;
  refCount: number;
}

export const CREDENTIAL_SOURCES = ['manual', 'gitlab', 'ci', 'feishu_approval', 'asset'] as const;
export type CredentialSource = (typeof CREDENTIAL_SOURCES)[number];
export const CREDENTIAL_SOURCE_LABELS: Record<CredentialSource, string> = {
  manual: '人工上传',
  gitlab: 'GitLab',
  ci: 'CI',
  feishu_approval: '飞书审批',
  asset: '资产系统',
};

export interface CredentialRequirement {
  key: string;
  name: string;
  hint: string;
  source?: CredentialSource;
  requiredItems?: string[];
  acceptance?: string;
  badExample?: string;
}

export interface CredentialValue {
  key: string;
  name: string;
  value: string;
  link: string;
  source?: CredentialSource;
  submittedAt: string;
  submittedBy: string;
}

export interface DomainInfo {
  id: string;
  key: string;
  name: string;
  description: string;
  highRisk: boolean;
  credentials: CredentialRequirement[];
  slaHours: number;
  keywords: string[];
  isActive: boolean;
  sortOrder: number;
  boundAgentIds: string[];
  boundMemberIds: string[];
}

export interface SaveDomainRequest {
  key: string;
  name: string;
  description: string;
  highRisk: boolean;
  credentials: CredentialRequirement[];
  slaHours: number;
  keywords: string[];
  agentIds: string[];
  memberIds: string[];
  isActive?: boolean;
}

export interface OverviewResponse {
  reports: ReportOverview;
  domainCount: number;
  inboxUnread: number;
  todayPending: number;
  slaOverdue: number;
  activeChains: ChainInfo[];
  recentActivities: ActivityInfo[];
}

export interface RouteScore {
  total: number;
  capability: number;
  success: number;
  capacity: number;
  reason: string;
}

export interface CandidateItem {
  kind: 'agent' | 'human';
  id: string;
  name: string;
  domains: string[];
  subtitle: string;
  score: RouteScore;
  eligible: boolean;
  blockers: string[];
  recommendedAction: 'direct' | 'hybrid' | 'none';
  hybridDecider: { memberId: string; name: string; action: string } | null;
  crossDomain?: boolean;
  meta: {
    admissionScore?: number | null;
    status?: AgentStatus;
    successRate?: number;
    load?: number;
    capacity?: number;
    authorizedActions?: string[];
  };
}

export interface RouteWeights {
  capability: number;
  success: number;
  capacity: number;
}

export interface CandidateResponse {
  domainKey: string;
  domainName: string;
  highRisk: boolean;
  threshold: number;
  weights: RouteWeights;
  candidates: CandidateItem[];
  topPick: CandidateItem | null;
  hybrid: CandidateItem | null;
  notice: string;
}

export interface IssueInfo {
  id: string;
  chainId: string;
  chainCode: string;
  chainTitle: string;
  seq: number;
  code: string;
  title: string;
  description: string;
  domainKey: string;
  domainName: string;
  assigneeType: AssigneeType | '';
  assigneeAgentId: string | null;
  assigneeMemberId: string | null;
  deciderMemberId: string | null;
  assigneeLabel: string;
  status: IssueStatus;
  requiresApproval: boolean;
  approvalLevel: number;
  blocked: boolean;
  dependsOn: string[];
  credentials: CredentialValue[];
  credentialsRequired: CredentialRequirement[];
  disabledCredentials: string[];
  domainChangedAt: string | null;
  routeScore: RouteScore | null;
  rejectionReason: string;
  slaDueAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpstreamRef {
  id: string;
  code: string;
  title: string;
  status: IssueStatus;
}

export interface IssueDetailResponse {
  issue: IssueInfo;
  upstream: UpstreamRef[];
  downstream: UpstreamRef[];
  activities: ActivityInfo[];
  approvals: ApprovalInfo[];
  permissions: ConsolePermissions;
  linkedSkills: SkillInfo[];
}

export interface EvidenceItem {
  name: string;
  url: string;
  note: string;
}

export interface ChainInfo {
  id: string;
  code: string;
  title: string;
  description: string;
  requesterId: string | null;
  requesterName: string;
  status: ChainStatus;
  source: string;
  slaDueAt: string | null;
  deliveredAt: string | null;
  acceptedAt: string | null;
  closedAt: string | null;
  conclusion: string;
  evidence: EvidenceItem[];
  createdAt: string;
  issues: IssueInfo[];
  progress: { done: number; total: number };
  overdue: boolean;
}

export interface ChainDetailResponse {
  chain: ChainInfo;
  activities: ActivityInfo[];
  permissions: ConsolePermissions;
}

export interface ActivityInfo {
  id: string;
  chainId: string | null;
  issueId: string | null;
  actorType: 'human' | 'agent' | 'system';
  actorName: string;
  action: string;
  detail: string;
  mentions: string[];
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface ApprovalInfo {
  id: string;
  issueId: string;
  issueCode: string;
  issueTitle: string;
  chainId: string;
  chainCode: string;
  level: ApprovalLevel;
  status: ApprovalStatus;
  approverMemberId: string | null;
  approverName: string;
  comment: string;
  decidedAt: string | null;
  createdAt: string;
}

export interface InboxItem {
  id: string;
  kind: 'approval' | 'rejected' | 'accept' | 'mention' | 'overdue';
  title: string;
  description: string;
  chainId: string;
  issueId: string | null;
  createdAt: string;
}

export interface InboxResponse {
  items: InboxItem[];
  unreadCount: number;
}

export const INBOX_BATCH_ACTIONS = ['approve', 'reject', 'accept', 'dismiss'] as const;
export type InboxBatchAction = (typeof INBOX_BATCH_ACTIONS)[number];
export const INBOX_BATCH_ACTION_LABELS: Record<InboxBatchAction, string> = {
  approve: '批量通过',
  reject: '批量驳回',
  accept: '批量签收',
  dismiss: '批量标记已处理',
};

export interface InboxBatchRequest {
  itemIds: string[];
  action: InboxBatchAction;
}

export interface ConsolePermissions {
  role: MemberRole;
  canManage: boolean;
  canApprove: boolean;
  canDispatch: boolean;
  canManageAgents: boolean;
  canSeeAll: boolean;
}

export interface MeResponse {
  member: MemberInfo;
  permissions: ConsolePermissions;
}

export interface ParseStage {
  title: string;
  description: string;
  domainKey: string;
  dependsOnIndex: number | null;
  requiresApproval: boolean;
  credentialsRequired: CredentialRequirement[];
  matchedKeywords: string[];
}

export interface ParseResponse {
  stages: ParseStage[];
  notice: string;
  source: 'rule';
}

export interface CreateChainStage {
  title: string;
  description: string;
  domainKey: string;
  dependsOnIndex: number | null;
}

export interface CreateChainRequest {
  title: string;
  description?: string;
  stages: CreateChainStage[];
  source?: string;
  clientRequestId?: string;
}

export interface UpdateIssueCredentialRequirementsRequest {
  requirements?: CredentialRequirement[];
  disabledCredentialKeys?: string[];
}

export interface UpdateIssueRequest {
  title?: string;
  domainKey?: string;
  dependsOnIssueId?: string | null;
}

export interface AssignIssueRequest {
  assigneeType: AssigneeType;
  agentId?: string;
  memberId?: string;
  deciderMemberId?: string;
  reason?: string;
}

export interface SubmitResult {
  ok: boolean;
  status: IssueStatus;
  message: string;
  missing?: string[];
}

export interface AutomationInfo {
  id: string;
  key: string;
  name: string;
  description: string;
  triggerType: string;
  enabled: boolean;
  runCount: number;
  lastRunAt: string | null;
  config: string;
  logs: AutomationLogInfo[];
}

export interface FeishuAdapterInfo {
  key: 'identity' | 'entry' | 'fact' | 'exit';
  name: string;
  description: string;
  status: 'pending' | 'configured';
  config: string;
  configHint: string;
}

export interface EngineSettings {
  admissionThreshold: number;
  routeWeights: RouteWeights;
  slaHours: { default: number; highRisk: number };
  feishuWebhook: string;
  feishuStatus: 'pending' | 'configured';
  adapters: FeishuAdapterInfo[];
}

export interface NotifyPrefs {
  onApproval: boolean;
  onReject: boolean;
  onOverdue: boolean;
  onAccept: boolean;
}

export interface ReportOverview {
  listedRate: { listed: number; total: number; rate: number };
  onTimeRate: { onTime: number; closed: number; rate: number };
  avgCloseHours: number | null;
  byDomain: { domainKey: string; domainName: string; total: number; open: number }[];
  byMemberLoad: {
    memberId: string;
    name: string;
    role: MemberRole;
    load: number;
    capacity: number;
    utilization: number;
  }[];
  overdueIssues: {
    id: string;
    code: string;
    title: string;
    chainId: string;
    chainCode: string;
    assigneeLabel: string;
    status: IssueStatus;
    slaDueAt: string;
    overdueHours: number;
  }[];
  chainCounts: { active: number; delivered: number; closed: number };
  reworkRate: { reworked: number; total: number; rate: number };
  assigneeSplit: { agent: number; human: number; hybrid: number; unassigned: number };
}

export type GateLedgerStatus = 'settled' | 'open';

export interface GateLedgerRow {
  id: string;
  source: 'activity' | 'history_sample';
  chainId: string | null;
  chainCode: string;
  issueId: string | null;
  issueCode: string;
  issueTitle: string;
  domainKey: string;
  domainName: string;
  assigneeLabel: string;
  missingItems: string[];
  returnedAt: string | null;
  settledAt: string | null;
  durationMinutes: number | null;
  handlerName: string;
  reasonRaw: string;
  status: GateLedgerStatus;
}

export interface GateLedgerSummary {
  total: number;
  settled: number;
  open: number;
  avgMinutes: number | null;
  avgSampleCount: number;
}

export interface GateLedgerResponse {
  rows: GateLedgerRow[];
  summary: GateLedgerSummary;
}

export interface MemberDetailResponse {
  member: MemberInfo;
  issues: IssueInfo[];
  stats: { successRate: number; activeLoad: number; remaining: number };
}

export interface AgentOnboardingInfo {
  author: string;
  source: string;
  sourceUrl: string;
  verdict: OnboardingVerdict;
  checks: OnboardingCheck[];
  missing: string[];
  missingCategory: OnboardingMissingCategory | null;
}

export interface AgentDetailResponse {
  agent: AgentInfo;
  issues: IssueInfo[];
  skills: SkillInfo[];
  threshold: number;
  onboarding: AgentOnboardingInfo | null;
}

export interface AgentUpsertRequest {
  name: string;
  domains: string[];
  tags: string[];
  repoUrl: string;
  entryCmd: string;
  assertions: number | null;
  runs: number | null;
  nodes: number | null;
  maintainer: string;
  admissionScore: number | null;
  hardGate: string;
  summary: string;
}

export interface SkillUpsertRequest {
  name: string;
  domainKey: string;
  description: string;
  content: string;
  agentIds: string[];
}

export interface AutomationUpsertRequest {
  name: string;
  description: string;
  triggerType: string;
  config: string;
}

export interface AutomationLogInfo {
  id: string;
  detail: string;
  createdAt: string;
}

export interface SavedViewInfo {
  id: string;
  name: string;
  view: string;
  status: string;
  domainKey: string;
  assigneeType: string;
}

export interface IssueBatchResult {
  issueId: string;
  code: string;
  ok: boolean;
  message: string;
}

export const ISSUE_BATCH_STATUS_ACTIONS = ['reset', 'cancel'] as const;
export type IssueBatchStatusAction = (typeof ISSUE_BATCH_STATUS_ACTIONS)[number];
export const ISSUE_BATCH_STATUS_LABELS: Record<IssueBatchStatusAction, string> = {
  reset: '退回待分派',
  cancel: '作废',
};

export interface ChatSendRequest {
  content: string;
}

export interface ChatSendResponse {
  messages: ChatMessageInfo[];
}

export interface ChatMessageInfo {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  chainId: string | null;
  meta: {
    suggestion?: { title: string; stages: ParseStage[] };
  };
  createdAt: string;
}

export interface SearchResponse {
  chains: { id: string; code: string; title: string; status: ChainStatus }[];
  issues: { id: string; code: string; title: string; status: IssueStatus; chainId: string }[];
  agents: { id: string; name: string; status: AgentStatus }[];
  members: { id: string; name: string; role: MemberRole }[];
  domains: { key: string; name: string }[];
}

export const ONBOARDING_VERDICTS = ['可直接接入', '只能登记', '待补权限'] as const;
export type OnboardingVerdict = (typeof ONBOARDING_VERDICTS)[number];
export const isOnboardingVerdict = (v: string): v is OnboardingVerdict =>
  (ONBOARDING_VERDICTS as readonly string[]).includes(v);

export const ONBOARDING_MISSING_CATEGORIES = ['A', 'B', 'C'] as const;
export type OnboardingMissingCategory = (typeof ONBOARDING_MISSING_CATEGORIES)[number];
export const isOnboardingMissingCategory = (v: string): v is OnboardingMissingCategory =>
  (ONBOARDING_MISSING_CATEGORIES as readonly string[]).includes(v);
export interface OnboardingMissingCategoryMeta {
  label: string;
  action: string;
}
export const ONBOARDING_MISSING_CATEGORY_META: Record<
  OnboardingMissingCategory,
  OnboardingMissingCategoryMeta
> = {
  A: {
    label: '仓库 404 / 不存在（GitHub API 404 或 gitee 404，私有或未公开）',
    action: '联系作者核对仓库归属与路径，将仓库转为公开（或确认仓库是否已创建/推送）；公开后由平台按三门槛复核代码实现与可运行入口。',
  },
  B: {
    label: '内网 GitLab 仓库，公网不可达、需登录授权',
    action: '平台侧走内网授权 / 只读镜像拉取这两个仓库做核验；或请作者把对应作业工程导出到公网可读仓库并补上运行入口。',
  },
  C: {
    label: 'BBS / 提交页需飞书登录才能取，公网只返回登录壳；正文、仓库地址、入口均未核验',
    action: '用飞书登录态逐篇采集 BBS 正文，补录公网仓库地址、入口命令与工种域；或通知作者直接在作业表备注中粘贴公网仓库链接与运行命令，再按三门槛复核。',
  },
};

export interface OnboardingCheck {
  key: 'repo' | 'implementation' | 'entry';
  label: string;
  passed: boolean;
  reason: string;
}

export type OnboardingReviewStatus = 'pending' | 'approved' | 'rejected';

export interface OnboardingCandidateInfo {
  id: string;
  name: string;
  domain: string;
  repo: string;
  entry: string;
  assertions: number | null;
  runs: number | null;
  nodes: number | null;
  maintainer: string;
  author: string;
  source: string;
  sourceUrl: string;
  verdict: OnboardingVerdict;
  missingCategory: OnboardingMissingCategory | null;
  missing: string[];
  checks: OnboardingCheck[];
  admissionScore: number | null;
  reviewStatus: OnboardingReviewStatus;
  reviewedBy: string;
  reviewedAt: string | null;
  agentId: string | null;
  note: string;
  createdAt: string;
}

export interface OnboardingImportRequest {
  raw: string;
  author?: string;
  source?: string;
  replace?: boolean;
}

export interface OnboardingResponse {
  records: OnboardingCandidateInfo[];
  threshold: number;
}

export interface OnboardingReviewRequest {
  action: 'approve' | 'reject';
  note?: string;
}

export interface MemberUpdateRequest {
  role?: MemberRole;
  title?: string;
  domains?: string[];
  capacity?: number;
  authorizedActions?: string[];
}

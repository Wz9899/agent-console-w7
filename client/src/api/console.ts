import type {
  ActivityInfo,
  AgentDetailResponse,
  AgentInfo,
  AgentUpsertRequest,
  AssignIssueRequest,
  AutomationInfo,
  AutomationUpsertRequest,
  CandidateResponse,
  ChainDetailResponse,
  ChainInfo,
  ChatMessageInfo,
  ChatSendResponse,
  CreateChainRequest,
  DomainInfo,
  EngineSettings,
  FeishuAdapterInfo,
  GateLedgerResponse,
  InboxBatchRequest,
  InboxResponse,
  IssueBatchStatusAction,
  IssueBatchResult,
  IssueDetailResponse,
  IssueInfo,
  MeResponse,
  MemberDetailResponse,
  MemberInfo,
  NotifyPrefs,
  OnboardingCandidateInfo,
  OnboardingImportRequest,
  OnboardingResponse,
  OnboardingReviewRequest,
  MemberUpdateRequest,
  OverviewResponse,
  ParseResponse,
  ReportOverview,
  SaveDomainRequest,
  SavedViewInfo,
  SearchResponse,
  SkillInfo,
  SkillUpsertRequest,
  SubmitResult,
  UpdateIssueCredentialRequirementsRequest,
  UpdateIssueRequest,
} from '@shared/api.interface';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './http';

export { getErrorMessage } from './http';

export interface SettingsResponse {
  engine: EngineSettings;
  feishuLinks: { label: string; url: string; note: string }[];
}

export interface EnginePatch {
  admissionThreshold?: number;
  routeWeights?: { capability: number; success: number; capacity: number };
  slaHours?: { default: number; highRisk: number };
  feishuWebhook?: string;
  adapters?: FeishuAdapterInfo[];
}

export interface AgentProfileInfo {
  agentId: string;
  constitution: string;
  workflow: string;
  version: number;
  memories: Array<{ id: string; kind: string; title: string; content: string; createdAt: string }>;
}

export const getAgentProfile = (id: string) => apiGet<AgentProfileInfo>(`/api/agents/${id}/profile`);
export const addAgentMemory = (id: string, body: { kind?: string; title?: string; content?: string }) =>
  apiPost<AgentProfileInfo>(`/api/agents/${id}/memory`, body);
export const attachAgentSkill = (id: string, skillId: string) =>
  apiPost<AgentProfileInfo>(`/api/agents/${id}/skills/${skillId}`);
export interface CompareMemoryResult {
  plain: { answer: string; elapsedMs: number };
  withMemory: { answer: string; elapsedMs: number };
  memoryUsed: string;
}
export const compareAgentMemory = (id: string, question: string) =>
  apiPost<CompareMemoryResult>(`/api/agents/${id}/compare`, { question });

export const listSkillOptions = () =>
  apiGet<Array<{ id: string; name: string; version: number }>>('/api/skill-options');

export interface HubAgentInfo {
  id: string;
  owner: string;
  week: string;
  name: string;
  tags: string[];
  domains: string[];
}

export interface HubInvokeResponse {
  agent: string;
  ok: boolean;
  answer: string;
  meta?: Record<string, unknown>;
  error?: string;
  elapsed_ms: number;
}

export const listHubAgents = () => apiGet<HubAgentInfo[]>('/api/agent-hub');
export const invokeHubAgent = (key: string, question: string) =>
  apiPost<HubInvokeResponse>(`/api/agent-hub/${key}/invoke`, { question });

export const getMe = () => apiGet<MeResponse>('/api/me');
export const getOverview = () => apiGet<OverviewResponse>('/api/me/overview');
export const getNotifyPrefs = () => apiGet<NotifyPrefs>('/api/me/notify');
export const updateNotifyPrefs = (prefs: Partial<NotifyPrefs>) =>
  apiPatch<NotifyPrefs>('/api/me/notify', prefs);
export const getSavedViews = () => apiGet<SavedViewInfo[]>('/api/me/views');
export const addSavedView = (view: Omit<SavedViewInfo, 'id'>) =>
  apiPost<SavedViewInfo[]>('/api/me/views', view);
export const removeSavedView = (id: string) => apiDelete<SavedViewInfo[]>(`/api/me/views/${id}`);
export const markInboxRead = () => apiPost<{ at: string }>('/api/inbox/read');

export const parseRequest = (text: string) => apiPost<ParseResponse>('/api/chains/parse', { text });
export const listChains = () => apiGet<ChainInfo[]>('/api/chains');
export const createChain = (req: CreateChainRequest) =>
  apiPost<ChainDetailResponse>('/api/chains', req);
export const getChainDetail = (id: string) => apiGet<ChainDetailResponse>(`/api/chains/${id}`);
export const acceptChain = (id: string) => apiPost<ChainDetailResponse>(`/api/chains/${id}/accept`);
export const reworkChain = (id: string, issueId: string, reason: string) =>
  apiPost<ChainDetailResponse>(`/api/chains/${id}/rework`, { issueId, reason });

export const listIssues = () => apiGet<{ items: IssueInfo[] }>('/api/issues');
export const getIssueDetail = (id: string) => apiGet<IssueDetailResponse>(`/api/issues/${id}`);
export const getIssueCandidates = (id: string, includeAllAgents = false) =>
  apiGet<CandidateResponse>(
    `/api/issues/${id}/candidates${includeAllAgents ? '?includeAllAgents=true' : ''}`,
  );
export const updateIssue = (id: string, body: UpdateIssueRequest) =>
  apiPatch<IssueDetailResponse>(`/api/issues/${id}`, body);
export const assignIssue = (id: string, dto: AssignIssueRequest) =>
  apiPost<IssueDetailResponse>(`/api/issues/${id}/assign`, dto);
export const updateIssueCredentialRequirements = (
  id: string,
  body: UpdateIssueCredentialRequirementsRequest,
) =>
  apiPatch<IssueDetailResponse>(`/api/issues/${id}/credential-requirements`, body);
export const submitIssue = (
  id: string,
  credentials: Array<{ key: string; value?: string; link?: string }>,
) => apiPost<SubmitResult>(`/api/issues/${id}/submit`, { credentials });
export const acceptIssue = (id: string, action: 'accept' | 'reject', comment: string) =>
  apiPost<SubmitResult>(`/api/issues/${id}/accept`, { action, comment });
export const runAgentOnIssue = (id: string) =>
  apiPost<SubmitResult & { run: { agent: string; key: string; elapsedMs: number } }>(
    `/api/issues/${id}/run-agent`,
  );
export const approveIssue = (id: string, action: 'approve' | 'reject', comment: string) =>
  apiPost<IssueDetailResponse>(`/api/issues/${id}/approve`, { action, comment });
export const batchAssignIssues = (issueIds: string[], dto: AssignIssueRequest) =>
  apiPost<IssueBatchResult[]>('/api/issues/batch/assign', { issueIds, ...dto });
export const batchStatusIssues = (issueIds: string[], action: IssueBatchStatusAction) =>
  apiPost<IssueBatchResult[]>('/api/issues/batch/status', { issueIds, action });

export const listMembers = () => apiGet<MemberInfo[]>('/api/members');
export const getMemberDetail = (id: string) => apiGet<MemberDetailResponse>(`/api/members/${id}`);
export const listAgents = () => apiGet<AgentInfo[]>('/api/agents');
export const getAgentDetail = (id: string) => apiGet<AgentDetailResponse>(`/api/agents/${id}`);
export const createAgent = (body: AgentUpsertRequest) => apiPost<AgentDetailResponse>('/api/agents', body);
export const updateAgent = (id: string, body: AgentUpsertRequest) =>
  apiPatch<AgentDetailResponse>(`/api/agents/${id}`, body);
export const updateAgentStatus = (id: string, status: string) =>
  apiPost<AgentDetailResponse>(`/api/agents/${id}/status`, { status });
export const listSkills = () => apiGet<SkillInfo[]>('/api/skills');
export const createSkill = (body: SkillUpsertRequest) => apiPost<SkillInfo[]>('/api/skills', body);
export const updateSkill = (id: string, body: SkillUpsertRequest) =>
  apiPatch<SkillInfo[]>(`/api/skills/${id}`, body);
export const listDomains = () => apiGet<DomainInfo[]>('/api/domains');
export const saveDomain = (body: SaveDomainRequest) => apiPost<DomainInfo[]>('/api/domains', body);
export const globalSearch = (q: string) =>
  apiGet<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`);

export const getSettings = () => apiGet<SettingsResponse>('/api/settings');
export const updateSettings = (patch: EnginePatch) => apiPut<SettingsResponse>('/api/settings', patch);
export const getInbox = () => apiGet<InboxResponse>('/api/inbox');
export const batchInbox = (body: InboxBatchRequest) =>
  apiPost<IssueBatchResult[]>('/api/inbox/batch', body);

export const getChatHistory = () => apiGet<{ messages: ChatMessageInfo[] }>('/api/chat');
export const sendChat = (content: string) => apiPost<ChatSendResponse>('/api/chat', { content });

export const listAutomations = () => apiGet<AutomationInfo[]>('/api/automations');
export const createAutomation = (body: AutomationUpsertRequest) =>
  apiPost<AutomationInfo[]>('/api/automations', body);
export const updateAutomation = (id: string, body: AutomationUpsertRequest) =>
  apiPatch<AutomationInfo[]>(`/api/automations/${id}`, body);
export const toggleAutomation = (id: string, enabled: boolean) =>
  apiPost<AutomationInfo[]>(`/api/automations/${id}/toggle`, { enabled });

export const getReports = () => apiGet<ReportOverview>('/api/reports');
export const getGateLedger = () => apiGet<GateLedgerResponse>('/api/reports/gate-ledger');

export const updateMember = (id: string, body: MemberUpdateRequest) =>
  apiPatch<MemberDetailResponse>(`/api/members/${id}`, body);

export const listOnboarding = () => apiGet<OnboardingResponse>('/api/onboarding');
export const importOnboarding = (body: OnboardingImportRequest) =>
  apiPost<OnboardingResponse>('/api/onboarding/import', body);
export const reviewOnboarding = (id: string, body: OnboardingReviewRequest) =>
  apiPost<OnboardingResponse>(`/api/onboarding/${id}/review`, body);
export type { OnboardingCandidateInfo };

export const listAudit = (params: {
  issueCode?: string;
  chainCode?: string;
  from?: string;
  to?: string;
}) => {
  const search = new URLSearchParams();
  if (params.issueCode) search.set('issueCode', params.issueCode);
  if (params.chainCode) search.set('chainCode', params.chainCode);
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  const qs = search.toString();
  return apiGet<ActivityInfo[]>(`/api/audit${qs ? `?${qs}` : ''}`);
};

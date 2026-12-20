import type { IssueInfo } from '@shared/api.interface';

export const SOURCE_LABELS: Record<string, string> = {
  manual: '手工新建',
  chat: '对话建单',
  feishu: '飞书消息',
};

export const ACTIVITY_ACTION_LABELS: Record<string, string> = {
  chain_created: '创建任务链',
  chain_accepted: '签收成品',
  chain_rework: '发起返工',
  chain_delivered: '成品交付',
  automation_run: '自动化触发',
  issue_assigned: '指派承接',
  issue_reassigned: '改派承接',
  issue_cross_domain_assigned: '跨域指派',
  issue_updated: '编辑环节',
  issue_domain_changed: '变更环节域',
  issue_credentials_updated: '更新凭证要求',
  issue_credential_disabled: '停用继承凭证',
  issue_credential_enabled: '启用继承凭证',
  issue_submitted: '提交审批',
  issue_rejected: '退回返工',
  issue_done: '环节收口',
  issue_handoff: '自动交接',
  issue_approval_rejected: '审批驳回',
  issue_approval_passed: '审批通过',
  issue_reset: '退回待分派',
  issue_unblocked: '前置解锁',
};

export function isIssueOverdue(issue: IssueInfo): boolean {
  if (!issue.slaDueAt) return false;
  if (issue.status === 'done' || issue.status === 'cancelled') return false;
  const due = new Date(issue.slaDueAt).getTime();
  if (Number.isNaN(due)) return false;
  return due < Date.now();
}

export type BreakpointKind = 'upstream' | 'approval' | 'log' | 'material';

export const BREAKPOINT_LABELS: Record<BreakpointKind, string> = {
  upstream: '等上游/前置卡住',
  approval: '等审批',
  log: '等日志',
  material: '等人补料',
};

const LOG_CREDENTIAL_PATTERN = /日志|log|流水|构建|ci|gitlab/i;

function missingCredentials(issue: IssueInfo): typeof issue.credentialsRequired {
  return issue.credentialsRequired.filter(
    (req) =>
      !issue.credentials.some(
        (value) => value.key === req.key && String(value.value ?? '').trim() !== '',
      ),
  );
}

export function getIssueBreakpoint(issue: IssueInfo): BreakpointKind | null {
  if (issue.status === 'done' || issue.status === 'cancelled') return null;
  if (issue.blocked || issue.status === 'blocked') return 'upstream';
  if (issue.status === 'waiting_approval') return 'approval';
  const missing = missingCredentials(issue);
  if (missing.length > 0) {
    const waitingForLog = missing.some(
      (req) =>
        req.source === 'gitlab' ||
        req.source === 'ci' ||
        LOG_CREDENTIAL_PATTERN.test(`${req.key} ${req.name} ${req.hint}`),
    );
    return waitingForLog ? 'log' : 'material';
  }
  if (issue.status === 'rejected' || issue.status === 'rework') return 'material';
  return null;
}

export interface ChainEta {
  at: Date | null;
  label: string;
  overdue: boolean;
}

export function estimateChainEta(
  issues: IssueInfo[],
  chain: { status: string; slaDueAt: string | null; closedAt: string | null; deliveredAt: string | null },
): ChainEta {
  if (chain.status === 'closed') {
    const closed = chain.closedAt ? new Date(chain.closedAt) : null;
    return {
      at: closed && !Number.isNaN(closed.getTime()) ? closed : null,
      label: '已收口',
      overdue: false,
    };
  }
  if (chain.status === 'delivered') {
    const delivered = chain.deliveredAt ? new Date(chain.deliveredAt) : null;
    return {
      at: delivered && !Number.isNaN(delivered.getTime()) ? delivered : null,
      label: '已交付，待签收',
      overdue: false,
    };
  }
  const active = issues.filter(
    (issue) => issue.status !== 'done' && issue.status !== 'cancelled',
  );
  const dueTimes = active
    .map((issue) => (issue.slaDueAt ? new Date(issue.slaDueAt).getTime() : NaN))
    .filter((time): time is number => !Number.isNaN(time));
  if (dueTimes.length === 0) {
    const fallback = chain.slaDueAt ? new Date(chain.slaDueAt) : null;
    if (fallback && !Number.isNaN(fallback.getTime())) {
      return { at: fallback, label: '预计完成', overdue: fallback.getTime() < Date.now() };
    }
    return { at: null, label: '待分派后计算', overdue: false };
  }
  const latest = Math.max(...dueTimes);
  const at = new Date(latest);
  return { at, label: '预计完成', overdue: latest < Date.now() };
}

interface HttpErrorLike {
  response?: {
    status?: number;
  };
}

export function isNotFoundError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as HttpErrorLike;
  return candidate.response?.status === 404;
}

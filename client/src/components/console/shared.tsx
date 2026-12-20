import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import {
  AGENT_STATUS_LABELS,
  APPROVAL_LEVEL_LABELS,
  ASSIGNEE_TYPE_LABELS,
  CHAIN_STATUS_LABELS,
  ISSUE_STATUS_LABELS,
  MEMBER_ROLE_LABELS,
  type AgentStatus,
  type ApprovalLevel,
  type AssigneeType,
  type ChainStatus,
  type CredentialRequirement,
  type CredentialValue,
  type IssueStatus,
  type MemberRole,
} from '@shared/api.interface';
import { cn } from '@/lib/utils';

const STATUS_STYLE: Record<IssueStatus, string> = {
  pending: 'bg-muted text-muted-foreground border-border',
  blocked: 'bg-status-warning/10 text-status-warning border-status-warning/40',
  in_progress: 'bg-status-info/10 text-status-info border-status-info/40',
  waiting_approval: 'bg-status-warning/15 text-status-warning border-status-warning/50',
  waiting_acceptance: 'bg-status-info/10 text-status-info border-status-info/40',
  rejected: 'bg-status-danger/10 text-status-danger border-status-danger/40',
  rework: 'bg-status-danger/10 text-status-danger border-status-danger/40',
  done: 'bg-status-success/10 text-status-success border-status-success/40',
  cancelled: 'bg-muted text-status-muted border-border line-through',
};

export const StatusBadge: React.FC<{ status: IssueStatus; className?: string }> = ({
  status,
  className,
}) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      STATUS_STYLE[status],
      className,
    )}
  >
    {ISSUE_STATUS_LABELS[status]}
  </span>
);

const CHAIN_STATUS_STYLE: Record<ChainStatus, string> = {
  active: 'bg-primary/10 text-primary border-primary/40',
  delivered: 'bg-status-warning/10 text-status-warning border-status-warning/40',
  closed: 'bg-status-success/10 text-status-success border-status-success/40',
  cancelled: 'bg-muted text-status-muted border-border',
};

export const ChainStatusBadge: React.FC<{ status: ChainStatus }> = ({ status }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      CHAIN_STATUS_STYLE[status],
    )}
  >
    {CHAIN_STATUS_LABELS[status]}
  </span>
);

const ROLE_STYLE: Record<MemberRole, string> = {
  requester: 'bg-muted text-foreground border-border',
  engineer: 'bg-status-info/10 text-status-info border-status-info/40',
  leader: 'bg-status-warning/10 text-status-warning border-status-warning/40',
  admin: 'bg-primary/10 text-primary border-primary/40',
};

export const RoleBadge: React.FC<{ role: MemberRole }> = ({ role }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      ROLE_STYLE[role],
    )}
  >
    {MEMBER_ROLE_LABELS[role]}
  </span>
);

const AGENT_STATUS_STYLE: Record<AgentStatus, string> = {
  listed: 'bg-status-success/10 text-status-success border-status-success/40',
  unlisted: 'bg-muted text-muted-foreground border-border',
  blocked: 'bg-status-danger/10 text-status-danger border-status-danger/40',
};

export const AgentStatusBadge: React.FC<{ status: AgentStatus }> = ({ status }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      AGENT_STATUS_STYLE[status],
    )}
  >
    {AGENT_STATUS_LABELS[status]}
  </span>
);

export const ApproverLevelBadge: React.FC<{ level: ApprovalLevel }> = ({ level }) => (
  <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
    {APPROVAL_LEVEL_LABELS[level]}
  </span>
);

export const AssigneeTypeBadge: React.FC<{ type: AssigneeType | '' }> = ({ type }) => {
  if (!type) {
    return <span className="text-[11px] text-muted-foreground">未指派</span>;
  }
  const style =
    type === 'agent'
      ? 'bg-status-info/10 text-status-info border-status-info/40'
      : type === 'hybrid'
        ? 'bg-primary/10 text-primary border-primary/40'
        : 'bg-muted text-foreground border-border';
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]', style)}>
      {ASSIGNEE_TYPE_LABELS[type]}
    </span>
  );
};

export const DomainChip: React.FC<{ name: string; highRisk?: boolean; className?: string }> = ({
  name,
  highRisk,
  className,
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[11px] whitespace-nowrap',
      highRisk
        ? 'border-primary/50 bg-primary/8 text-primary'
        : 'border-border bg-secondary text-secondary-foreground',
      className,
    )}
  >
    {name}
    {highRisk ? <span className="font-semibold">高风险</span> : null}
  </span>
);

export const CodePlate: React.FC<{ code: string; className?: string }> = ({ code, className }) => (
  <span className={cn('code-plate', className)}>{code}</span>
);

export const GateBar: React.FC<{
  required: CredentialRequirement[];
  values: CredentialValue[];
  className?: string;
}> = ({ required, values, className }) => {
  if (required.length === 0) {
    return <span className="text-[11px] text-muted-foreground">无需凭证</span>;
  }
  const submitted = (key: string) =>
    values.some((v) => v.key === key && (v.value.trim() !== '' || v.link.trim() !== ''));
  const filled = required.filter((r) => submitted(r.key)).length;
  return (
    <span className={cn('gate-seg', className)} title={`凭证 ${filled}/${required.length}`} aria-label={`凭证 ${filled}/${required.length}`}>
      {required.map((r) => (
        <i key={r.key} className={submitted(r.key) ? 'on' : 'miss'} />
      ))}
    </span>
  );
};

export const ScoreBar: React.FC<{
  label: string;
  value: number;
  max?: number;
  color?: string;
}> = ({ label, value, max = 100, color = 'bg-primary' }) => {
  const percent = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', color)} style={{ width: `${percent}%` }} />
      </div>
      <span className="tnum w-10 shrink-0 text-right text-[11px] text-foreground">{value}</span>
    </div>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0">
      <h1 className="font-display text-2xl font-bold leading-tight text-foreground">{title}</h1>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}> = ({ title, description, action, icon }) => (
  <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-card/60 px-6 py-10 text-center">
    <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
      {icon ?? <Inbox className="h-5 w-5" />}
    </div>
    <p className="text-sm font-medium text-foreground">{title}</p>
    {description ? <p className="mt-1 max-w-md text-[13px] text-muted-foreground">{description}</p> : null}
    {action ? <div className="mt-3">{action}</div> : null}
  </div>
);

export const ErrorBlock: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div className="flex items-start gap-2 rounded-md border border-status-danger/40 bg-status-danger/5 px-3 py-2 text-[13px] text-status-danger">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
    <span className="flex-1 break-words">{message}</span>
    {onRetry ? (
      <button type="button" className="shrink-0 underline" onClick={onRetry}>
        重试
      </button>
    ) : null}
  </div>
);

export const InitialsAvatar: React.FC<{ name: string; kind?: 'human' | 'agent'; size?: 'sm' | 'md' | 'lg' }> = ({
  name,
  kind = 'human',
  size = 'md',
}) => {
  const sizeClass = size === 'sm' ? 'h-6 w-6 text-[10px]' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-8 w-8 text-xs';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        kind === 'agent' ? 'bg-foreground text-card' : 'bg-primary/12 text-primary',
        sizeClass,
      )}
      aria-hidden
    >
      {name.slice(0, kind === 'agent' ? 1 : 1)}
    </span>
  );
};

export const CardShell: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <div className={cn('rounded-md border border-border bg-card p-3 shadow-xs', className)}>
    {children}
  </div>
);

export const SectionSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-16 animate-pulse rounded-md border border-border bg-card/70" />
    ))}
  </div>
);

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtRelative(value: string | null | undefined): string {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '—';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

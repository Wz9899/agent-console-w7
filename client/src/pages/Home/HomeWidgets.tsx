import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import {
  ASSIGNEE_TYPE_LABELS,
  CHAIN_STATUS_LABELS,
  type ActivityInfo,
  type ChainInfo,
  type ReportOverview,
} from '@shared/api.interface';
import {
  ChainStatusBadge,
  EmptyState,
  fmtDateTime,
  fmtRelative,
} from '@client/src/components/console/shared';
import { Card } from '@client/src/components/ui/card';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@/lib/utils';

type DomainBucket = ReportOverview['byDomain'][number];
type ActivityActor = ActivityInfo['actorType'];

export const Panel: React.FC<{
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, hint, action, children, className }) => (
  <Card className={cn('rounded-md border-border bg-card p-3 shadow-xs', className)}>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="font-display text-[14px] font-bold text-foreground">{title}</h2>
        {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
      </div>
      {action ? <div className="flex items-center gap-2">{action}</div> : null}
    </div>
    {children}
  </Card>
);

export type MetricTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_STYLE: Record<MetricTone, string> = {
  primary: 'border-primary/40 bg-primary/10 text-primary',
  success: 'border-status-success/40 bg-status-success/10 text-status-success',
  warning: 'border-status-warning/40 bg-status-warning/10 text-status-warning',
  danger: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
  info: 'border-status-info/40 bg-status-info/10 text-status-info',
  neutral: 'border-border bg-secondary text-secondary-foreground',
};

export const MetricCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ReactNode;
  tone?: MetricTone;
  to?: string;
  className?: string;
}> = ({ label, value, hint, icon, tone = 'neutral', to, className }) => {
  const base = 'block rounded-md border border-border bg-card p-3 shadow-xs transition-colors';
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] text-muted-foreground">{label}</span>
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border',
            TONE_STYLE[tone],
          )}
        >
          {icon}
        </span>
      </div>
      <p className="tnum mt-2 text-[24px] font-bold leading-none text-foreground">{value}</p>
      {hint ? <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{hint}</p> : null}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={cn(base, 'hover:border-primary/50 hover:bg-accent/40', className)}>
        {inner}
      </Link>
    );
  }
  return <Card className={cn(base, className)}>{inner}</Card>;
};

interface ChainCountItem {
  key: keyof ReportOverview['chainCounts'];
  label: string;
  valueClass: string;
}

const CHAIN_COUNT_ITEMS: ChainCountItem[] = [
  { key: 'active', label: CHAIN_STATUS_LABELS.active, valueClass: 'text-primary' },
  { key: 'delivered', label: CHAIN_STATUS_LABELS.delivered, valueClass: 'text-status-warning' },
  { key: 'closed', label: CHAIN_STATUS_LABELS.closed, valueClass: 'text-status-success' },
];

export const ChainCountsCard: React.FC<{
  counts: ReportOverview['chainCounts'];
  className?: string;
}> = ({ counts, className }) => (
  <Card className={cn('rounded-md border-border bg-card p-3 shadow-xs', className)}>
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12px] text-muted-foreground">链状态计数</span>
      <Layers className="h-4 w-4 text-muted-foreground" />
    </div>
    <div className="mt-2 grid grid-cols-3 gap-2">
      {CHAIN_COUNT_ITEMS.map((item: ChainCountItem) => (
        <div
          key={item.key}
          className="rounded-md border border-border bg-background/60 px-2.5 py-2"
        >
          <p className="text-[11px] text-muted-foreground">{item.label}</p>
          <p className={cn('tnum mt-1 text-[18px] font-bold leading-none', item.valueClass)}>
            {counts[item.key]}
          </p>
        </div>
      ))}
    </div>
  </Card>
);

export const DomainBreakdown: React.FC<{ items: ReportOverview['byDomain'] }> = ({ items }) => {
  if (items.length === 0) {
    return (
      <EmptyState
        title="暂无环节分布"
        description="还没有拆出环节的任务链，创建第一条诉求后这里会按域汇总。"
        icon={<Layers className="h-5 w-5" />}
        action={
          <Link
            to="/work"
            className="text-[13px] text-primary underline-offset-2 hover:underline"
          >
            前往工作看板
          </Link>
        }
      />
    );
  }
  const maxTotal: number = Math.max(1, ...items.map((d: DomainBucket) => d.total));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-primary" />
          进行中
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-status-success/70" />
          已收口
        </span>
      </div>
      <ul className="space-y-1">
        {items.map((bucket: DomainBucket) => {
          const openPct: number =
            bucket.total > 0 ? Math.round((bucket.open / bucket.total) * 100) : 0;
          const widthPct: number = Math.max(4, Math.round((bucket.total / maxTotal) * 100));
          return (
            <li key={bucket.domainKey}>
              <Link
                to={`/work?domain=${encodeURIComponent(bucket.domainKey)}`}
                className="block rounded-md px-2 py-1.5 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {bucket.domainName}
                  </span>
                  <span className="tnum shrink-0 text-[12px] text-muted-foreground">
                    进行中 {bucket.open} / 共 {bucket.total}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="flex h-full overflow-hidden rounded-full"
                    style={{ width: `${widthPct}%` }}
                  >
                    {bucket.open > 0 ? (
                      <span className="h-full bg-primary" style={{ width: `${openPct}%` }} />
                    ) : null}
                    {bucket.open < bucket.total ? (
                      <span
                        className="h-full bg-status-success/70"
                        style={{ width: `${100 - openPct}%` }}
                      />
                    ) : null}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

interface SplitRow {
  key: string;
  label: string;
  value: number;
  barClass: string;
}

export const AssigneeSplitCard: React.FC<{ split: ReportOverview['assigneeSplit'] }> = ({
  split,
}) => {
  const rows: SplitRow[] = [
    { key: 'agent', label: ASSIGNEE_TYPE_LABELS.agent, value: split.agent, barClass: 'bg-status-info' },
    { key: 'human', label: ASSIGNEE_TYPE_LABELS.human, value: split.human, barClass: 'bg-primary' },
    {
      key: 'hybrid',
      label: ASSIGNEE_TYPE_LABELS.hybrid,
      value: split.hybrid,
      barClass: 'bg-status-warning',
    },
    { key: 'unassigned', label: '未指派', value: split.unassigned, barClass: 'bg-muted-foreground/40' },
  ];
  const total: number = rows.reduce((sum: number, row: SplitRow) => sum + row.value, 0);
  if (total === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-center">
        <p className="text-[13px] text-muted-foreground">暂无环节，无法统计承接方分布</p>
        <Link to="/work" className="text-[12px] text-primary underline-offset-2 hover:underline">
          前往工作看板
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
        {rows
          .filter((row: SplitRow) => row.value > 0)
          .map((row: SplitRow) => (
            <span
              key={row.key}
              className={row.barClass}
              style={{ width: `${(row.value / total) * 100}%` }}
            />
          ))}
      </div>
      <ul className="grid grid-cols-2 gap-2">
        {rows.map((row: SplitRow) => (
          <li
            key={row.key}
            className="flex items-center gap-2 rounded-md border border-border bg-background/60 px-2 py-1.5"
          >
            <span className={cn('h-2 w-2 shrink-0 rounded-full', row.barClass)} />
            <span className="flex-1 truncate text-[12px] text-muted-foreground">{row.label}</span>
            <span className="tnum text-[13px] font-semibold text-foreground">{row.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const ActiveChainList: React.FC<{ chains: ChainInfo[] }> = ({ chains }) => {
  if (chains.length === 0) {
    return (
      <EmptyState
        title="当前没有进行中的链"
        description="新建诉求或批量接入后，可在这里跟进任务链进度。"
        icon={<Layers className="h-5 w-5" />}
        action={
          <Link
            to="/work"
            className="text-[13px] text-primary underline-offset-2 hover:underline"
          >
            前往工作看板
          </Link>
        }
      />
    );
  }
  return (
    <ul className="space-y-1.5">
      {chains.map((chain: ChainInfo) => (
        <li key={chain.id}>
          <Link
            to={`/chains/${chain.id}`}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border bg-background/50 px-2.5 py-2 transition-colors hover:border-primary/40 hover:bg-accent/40"
          >
            <span className="code-plate">{chain.code}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
              {chain.title}
            </span>
            <ChainStatusBadge status={chain.status} />
            <span className="tnum text-[11px] text-muted-foreground">
              {chain.progress.done}/{chain.progress.total}
            </span>
            {chain.overdue ? (
              <span className="text-[11px] font-semibold text-status-danger">逾期</span>
            ) : null}
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
};

const ACTOR_TYPE_LABELS: Record<ActivityActor, string> = {
  human: '人工',
  agent: '智能体',
  system: '系统',
};

const ACTOR_DOT_STYLE: Record<ActivityActor, string> = {
  human: 'bg-primary',
  agent: 'bg-status-info',
  system: 'bg-muted-foreground',
};

export const ActivityTimeline: React.FC<{ activities: ActivityInfo[] }> = ({ activities }) => {
  if (activities.length === 0) {
    return <p className="py-4 text-center text-[13px] text-muted-foreground">暂无动态记录</p>;
  }
  return (
    <ol className="relative ml-1 space-y-3 border-l border-border pl-4">
      {activities.map((act: ActivityInfo) => (
        <li key={act.id} className="relative">
          <span
            className={cn(
              'absolute -left-[20px] top-1 h-2 w-2 rounded-full ring-2 ring-card',
              ACTOR_DOT_STYLE[act.actorType],
            )}
          />
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
            <span className="font-medium text-foreground">{act.actorName}</span>
            <span className="text-muted-foreground">{ACTOR_TYPE_LABELS[act.actorType]}</span>
            {act.chainId ? (
              <Link to={`/chains/${act.chainId}`} className="text-primary hover:underline">
                查看链
              </Link>
            ) : null}
            <span
              className="tnum ml-auto text-[11px] text-muted-foreground"
              title={fmtDateTime(act.createdAt)}
            >
              {fmtRelative(act.createdAt)}
            </span>
          </div>
          <p className="mt-0.5 line-clamp-2 break-words text-[13px] text-muted-foreground">
            {act.detail || act.action}
          </p>
        </li>
      ))}
    </ol>
  );
};

export const HomeSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_: unknown, i: number) => (
        <div key={i} className="rounded-md border border-border bg-card p-3 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-7 rounded-md" />
          </div>
          <Skeleton className="mt-2 h-7 w-24" />
          <Skeleton className="mt-2 h-3 w-32" />
        </div>
      ))}
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-md border border-border bg-card p-3 shadow-xs sm:col-span-2">
        <Skeleton className="h-3 w-20" />
        <div className="mt-2 grid grid-cols-3 gap-2">
          {Array.from({ length: 3 }).map((_: unknown, i: number) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
      {Array.from({ length: 2 }).map((_: unknown, i: number) => (
        <div key={i} className="rounded-md border border-border bg-card p-3 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-7 rounded-md" />
          </div>
          <Skeleton className="mt-2 h-7 w-16" />
          <Skeleton className="mt-2 h-3 w-24" />
        </div>
      ))}
    </div>
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="rounded-md border border-border bg-card p-3 shadow-xs">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-2.5 w-full rounded-full" />
        <div className="mt-3 grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_: unknown, i: number) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="rounded-md border border-border bg-card p-3 shadow-xs lg:col-span-2">
        <Skeleton className="h-4 w-24" />
        <div className="mt-3 space-y-2">
          {Array.from({ length: 4 }).map((_: unknown, i: number) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      {Array.from({ length: 2 }).map((_: unknown, i: number) => (
        <div key={i} className="rounded-md border border-border bg-card p-3 shadow-xs">
          <Skeleton className="h-4 w-28" />
          <div className="mt-3 space-y-2">
            {Array.from({ length: 4 }).map((__: unknown, j: number) => (
              <Skeleton key={j} className="h-10 w-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

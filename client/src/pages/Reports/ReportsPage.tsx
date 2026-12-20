import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ChainStatus, ReportOverview } from '@shared/api.interface';
import { CHAIN_STATUS_LABELS } from '@shared/api.interface';
import { getErrorMessage, getReports } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  CardShell,
  CodePlate,
  EmptyState,
  ErrorBlock,
  PageHeader,
  RoleBadge,
  StatusBadge,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import GateLedgerSection from './GateLedgerSection';

const ASSIGNEE_SPLIT_ITEMS: {
  key: 'agent' | 'human' | 'hybrid' | 'unassigned';
  label: string;
  bar: string;
}[] = [
  { key: 'agent', label: '智能体', bar: 'bg-status-info' },
  { key: 'human', label: '人工', bar: 'bg-foreground' },
  { key: 'hybrid', label: '人机协同', bar: 'bg-primary' },
  { key: 'unassigned', label: '未指派', bar: 'bg-muted-foreground/40' },
];

const CHAIN_COUNT_ITEMS: { key: ChainStatus; tone: string }[] = [
  { key: 'active', tone: 'text-status-info' },
  { key: 'delivered', tone: 'text-status-warning' },
  { key: 'closed', tone: 'text-status-success' },
];

const SectionTitle: React.FC<{ title: string; right?: React.ReactNode }> = ({ title, right }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="font-display text-[15px] font-bold text-foreground">{title}</h2>
    {right}
  </div>
);

const MetricCard: React.FC<{ label: string; value: string; hint: string }> = ({
  label,
  value,
  hint,
}) => (
  <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-3 shadow-xs">
    <p className="text-[12px] text-muted-foreground">{label}</p>
    <p className="tnum text-[24px] font-semibold leading-tight text-foreground">{value}</p>
    <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>
  </div>
);

const ReportsSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="space-y-2 rounded-md border border-border bg-card p-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
    <Skeleton className="h-3 w-3/4" />
    <div className="grid gap-3 lg:grid-cols-2">
      {Array.from({ length: 2 }).map((_, index) => (
        <div key={index} className="space-y-2.5 rounded-md border border-border bg-card p-3">
          <Skeleton className="h-5 w-28" />
          {Array.from({ length: 4 }).map((__, rowIndex) => (
            <Skeleton key={rowIndex} className="h-6 w-full" />
          ))}
        </div>
      ))}
    </div>
    <div className="space-y-2 rounded-md border border-border bg-card p-3">
      <Skeleton className="h-5 w-28" />
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  </div>
);

interface ReportContentProps {
  data: ReportOverview;
}

const ReportContent: React.FC<ReportContentProps> = ({ data }) => {
  const maxDomainTotal = useMemo(
    () => Math.max(1, ...data.byDomain.map((row) => row.total)),
    [data.byDomain],
  );
  const splitTotal =
    data.assigneeSplit.agent +
    data.assigneeSplit.human +
    data.assigneeSplit.hybrid +
    data.assigneeSplit.unassigned;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <MetricCard
          label="上架率"
          value={`${data.listedRate.rate}%`}
          hint={`${data.listedRate.listed}/${data.listedRate.total} 个智能体已上架`}
        />
        <MetricCard
          label="按时收口率"
          value={`${data.onTimeRate.rate}%`}
          hint={`${data.onTimeRate.onTime}/${data.onTimeRate.closed} 条已收口链在 SLA 内`}
        />
        <MetricCard
          label="平均收口时长"
          value={data.avgCloseHours === null ? '—' : `${data.avgCloseHours} 小时`}
          hint="已收口链从建链到收口的平均小时数"
        />
        <MetricCard
          label="返工率"
          value={`${data.reworkRate.rate}%`}
          hint={`${data.reworkRate.reworked}/${data.reworkRate.total} 条链发生过返工`}
        />
        <CardShell className="flex flex-col gap-2">
          <p className="text-[12px] text-muted-foreground">链状态分布</p>
          <div className="flex items-end justify-between gap-2">
            {CHAIN_COUNT_ITEMS.map((item) => (
              <div key={item.key} className="flex min-w-0 flex-col">
                <span className={cn('tnum text-[20px] font-semibold leading-tight', item.tone)}>
                  {data.chainCounts[item.key]}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {CHAIN_STATUS_LABELS[item.key]}
                </span>
              </div>
            ))}
          </div>
        </CardShell>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        统计口径：按时收口率 = 在 SLA 截止前收口的已收口链占比；平均收口时长 = 已收口链从建链到收口的平均小时数（无已收口链显示 —）；返工率 = 发生过返工的链占比；上架率 = 已上架且未触发硬闸的智能体占比；链状态分布与承接方分布按当前可见链与环节统计。
      </p>

      <div className="grid gap-3 lg:grid-cols-2">
        <CardShell className="flex flex-col gap-3">
          <SectionTitle
            title="按域分布"
            right={<span className="text-[11px] text-muted-foreground">总数 / 未收口</span>}
          />
          {data.byDomain.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title="暂无域分布"
              description="当前可见范围内还没有环节数据。"
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/work">前往工作看板</Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {data.byDomain.map((row) => {
                const totalPct = Math.max(2, Math.round((row.total / maxDomainTotal) * 100));
                const openPct = row.total > 0 ? Math.round((row.open / row.total) * totalPct) : 0;
                return (
                  <div key={row.domainKey} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate text-foreground" title={row.domainName}>
                        {row.domainName}
                      </span>
                      <span className="tnum shrink-0 text-muted-foreground">
                        <span className="font-semibold text-foreground">{row.total}</span> / {row.open}
                      </span>
                    </div>
                    <div
                      className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
                      title={`${row.domainName}：总数 ${row.total}，未收口 ${row.open}`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-primary/25"
                        style={{ width: `${totalPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-primary"
                        style={{ width: `${openPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block h-2 w-3 rounded-sm bg-primary" />
                  未收口
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block h-2 w-3 rounded-sm bg-primary/25" />
                  总数
                </span>
              </div>
            </div>
          )}
        </CardShell>

        <CardShell className="flex flex-col gap-3">
          <SectionTitle
            title="承接方分布"
            right={<span className="tnum text-[11px] text-muted-foreground">共 {splitTotal} 个环节</span>}
          />
          {splitTotal === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title="暂无承接方数据"
              description="当前可见范围内还没有环节。"
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/work">前往工作看板</Link>
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              <div
                className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label="承接方分布"
              >
                {ASSIGNEE_SPLIT_ITEMS.map((item) => {
                  const count = data.assigneeSplit[item.key];
                  if (count <= 0) return null;
                  return (
                    <div
                      key={item.key}
                      className={cn('h-full', item.bar)}
                      style={{ width: `${(count / splitTotal) * 100}%` }}
                      title={`${item.label} ${count}`}
                    />
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ASSIGNEE_SPLIT_ITEMS.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 rounded-[4px] border border-border bg-secondary/40 px-2 py-1 text-[12px]"
                  >
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <i className={cn('inline-block h-2 w-2 rounded-full', item.bar)} />
                      {item.label}
                    </span>
                    <span className="tnum font-semibold text-foreground">
                      {data.assigneeSplit[item.key]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardShell>
      </div>

      <CardShell className="flex flex-col gap-3">
        <SectionTitle
          title="成员负荷"
          right={<span className="text-[11px] text-muted-foreground">负荷 / 容量</span>}
        />
        {data.byMemberLoad.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="暂无成员负荷"
            description="还没有成员绑定域或承接在办环节。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/team">查看团队</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
            {data.byMemberLoad.map((member) => {
              const pct = Math.max(0, Math.min(100, Math.round(member.utilization)));
              const barTone =
                member.utilization >= 100
                  ? 'bg-status-danger'
                  : member.utilization >= 80
                    ? 'bg-status-warning'
                    : 'bg-primary';
              return (
                <div key={member.memberId} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Link
                        to={`/team/member/${member.memberId}`}
                        className="truncate font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {member.name}
                      </Link>
                      <RoleBadge role={member.role} />
                    </span>
                    <span className="tnum shrink-0 text-muted-foreground">
                      <span className="font-semibold text-foreground">{member.load}</span> /{' '}
                      {member.capacity}
                    </span>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`${member.name} 负荷 ${member.load}/${member.capacity}`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={cn('h-full rounded-full transition-[width] duration-300', barTone)}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardShell>

      <CardShell className="flex flex-col gap-3">
        <SectionTitle
          title="逾期未收口"
          right={
            <span className="tnum inline-flex items-center rounded-full border border-status-danger/40 bg-status-danger/10 px-2 py-0.5 text-[11px] font-medium text-status-danger">
              {data.overdueIssues.length} 项
            </span>
          }
        />
        {data.overdueIssues.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="暂无逾期环节"
            description="当前可见范围内没有超过 SLA 截止时间仍未收口的环节。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/work">前往工作看板</Link>
              </Button>
            }
          />
        ) : (
          <>
            <div className="space-y-2 md:hidden">
              {data.overdueIssues.map((issue) => (
                <article
                  key={issue.id}
                  className="space-y-1.5 rounded-md border border-border bg-card p-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link to={`/issues/${issue.id}`} className="inline-flex">
                      <CodePlate code={issue.code} />
                    </Link>
                    <StatusBadge status={issue.status} />
                    <span className="tnum ml-auto text-[11px] font-semibold text-status-danger">
                      +{issue.overdueHours}h
                    </span>
                  </div>
                  <Link
                    to={`/issues/${issue.id}`}
                    className="block break-words text-[13px] font-medium text-foreground"
                  >
                    {issue.title}
                  </Link>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>
                      所属链：
                      <Link to={`/chains/${issue.chainId}`} className="tnum text-foreground">
                        {issue.chainCode || '—'}
                      </Link>
                    </span>
                    <span>承接方：{issue.assigneeLabel || '未指派'}</span>
                    <span className="tnum">SLA：{fmtDateTime(issue.slaDueAt)}</span>
                  </div>
                </article>
              ))}
            </div>
            <div className="kanban-scroll -mx-1 hidden overflow-x-auto px-1 md:block">
              <table className="w-full min-w-[780px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">编号</th>
                  <th className="py-1.5 pr-3 font-medium">标题</th>
                  <th className="py-1.5 pr-3 font-medium">所属链</th>
                  <th className="py-1.5 pr-3 font-medium">承接方</th>
                  <th className="py-1.5 pr-3 font-medium">状态</th>
                  <th className="py-1.5 pr-3 font-medium">SLA 截止</th>
                  <th className="py-1.5 text-right font-medium">逾期小时</th>
                </tr>
              </thead>
              <tbody>
                {data.overdueIssues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="border-b border-border/70 transition-colors last:border-b-0 hover:bg-accent/40"
                  >
                    <td className="py-2 pr-3 align-middle">
                      <Link
                        to={`/issues/${issue.id}`}
                        aria-label={`查看环节 ${issue.code}`}
                        className="inline-flex"
                      >
                        <CodePlate code={issue.code} />
                      </Link>
                    </td>
                    <td className="max-w-[240px] py-2 pr-3 align-middle">
                      <Link
                        to={`/issues/${issue.id}`}
                        className="line-clamp-1 text-foreground hover:text-primary hover:underline"
                        title={issue.title}
                      >
                        {issue.title}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <Link
                        to={`/chains/${issue.chainId}`}
                        className="tnum text-muted-foreground hover:text-primary hover:underline"
                      >
                        {issue.chainCode || '—'}
                      </Link>
                    </td>
                    <td className="max-w-[160px] truncate py-2 pr-3 align-middle text-foreground">
                      {issue.assigneeLabel || '未指派'}
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <StatusBadge status={issue.status} />
                    </td>
                    <td className="tnum py-2 pr-3 align-middle text-muted-foreground">
                      {fmtDateTime(issue.slaDueAt)}
                    </td>
                    <td className="tnum py-2 text-right align-middle font-semibold text-status-danger">
                      +{issue.overdueHours}
                    </td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          </>
        )}
      </CardShell>

      <GateLedgerSection />
    </div>
  );
};

const ReportsPage: React.FC = () => {
  const reportsQuery = useQuery({ queryKey: ['reports'], queryFn: getReports });
  const data = reportsQuery.data;

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="报表"
        subtitle="跨域通用的进度、时效与负荷统计，不绑定任何单一业务域。"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[12px]"
            disabled={reportsQuery.isFetching}
            onClick={() => reportsQuery.refetch()}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', reportsQuery.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      {reportsQuery.isLoading ? (
        <ReportsSkeleton />
      ) : reportsQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(reportsQuery.error, '加载报表失败')}
          onRetry={() => reportsQuery.refetch()}
        />
      ) : !data ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="暂无报表数据"
          description="当前可见范围内还没有可统计的数据。"
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/work">前往工作看板</Link>
            </Button>
          }
        />
      ) : (
        <ReportContent data={data} />
      )}
    </div>
  );
};

export default ReportsPage;

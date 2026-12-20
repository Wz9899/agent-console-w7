import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Clock,
  Inbox,
  Layers,
  ListTodo,
  Plus,
  RotateCcw,
  SquareKanban,
  Timer,
} from 'lucide-react';
import { MEMBER_ROLE_LABELS, type MemberRole } from '@shared/api.interface';
import { getErrorMessage, getMe, getOverview } from '@client/src/api/console';
import { EmptyState, ErrorBlock, PageHeader } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  ActiveChainList,
  ActivityTimeline,
  AssigneeSplitCard,
  ChainCountsCard,
  DomainBreakdown,
  HomeSkeleton,
  MetricCard,
  Panel,
} from './HomeWidgets';

interface QuickEntryItem {
  to: string;
  label: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string }>;
  roles?: MemberRole[];
}

const QUICK_ENTRIES: QuickEntryItem[] = [
  { to: '/inbox', label: '收件箱', hint: '待审批、退回、待签收与提及', Icon: Inbox },
  { to: '/work', label: '工作看板', hint: '按状态列处理全部环节', Icon: SquareKanban },
  {
    to: '/reports',
    label: '报表',
    hint: '上架率、按时收口与域分布',
    Icon: BarChart3,
    roles: ['admin', 'engineer'],
  },
  {
    to: '/onboarding',
    label: '批量接入',
    hint: '智能体准入检查与批量登记',
    Icon: Plus,
    roles: ['admin'],
  },
];

const QuickEntries: React.FC<{ entries: QuickEntryItem[] }> = ({ entries }) => (
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    {entries.map((entry: QuickEntryItem) => {
      const Icon = entry.Icon;
      return (
        <Link
          key={entry.to}
          to={entry.to}
          className="group flex items-center gap-2.5 rounded-md border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary/50 hover:bg-accent/40"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-foreground transition-colors group-hover:border-primary/40 group-hover:bg-primary/10 group-hover:text-primary">
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-foreground">{entry.label}</span>
            <span className="block truncate text-[11px] text-muted-foreground">{entry.hint}</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
        </Link>
      );
    })}
  </div>
);

const HomePage: React.FC = () => {
  const { effectiveRole, isPreviewMode } = useRolePreview();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const overviewQuery = useQuery({ queryKey: ['overview'], queryFn: getOverview });

  const me = meQuery.data;
  const overview = overviewQuery.data;
  const reports = overview?.reports;
  const visibleEntries: QuickEntryItem[] = QUICK_ENTRIES.filter(
    (entry: QuickEntryItem) =>
      !entry.roles || (effectiveRole !== null && entry.roles.includes(effectiveRole)),
  );

  const identity = meQuery.isLoading ? (
    <Skeleton className="h-7 w-36 rounded-full" />
  ) : me ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[12px] text-muted-foreground">
      <span className="font-medium text-foreground">{me.member.name}</span>
      <span>{effectiveRole ? MEMBER_ROLE_LABELS[effectiveRole] : MEMBER_ROLE_LABELS[me.member.role]}</span>
      {isPreviewMode ? (
        <span className="rounded-full bg-status-warning/15 px-1.5 py-0.5 text-[10px] text-status-warning">
          视角预览
        </span>
      ) : null}
      {me.member.isDemo ? (
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">示例画像</span>
      ) : null}
    </span>
  ) : null;

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="跨域总览"
        subtitle="跨工种查看任务链、环节、承接方与 SLA 的整体运转情况"
        actions={identity}
      />

      {meQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(meQuery.error, '加载当前成员失败')}
          onRetry={() => void meQuery.refetch()}
        />
      ) : null}

      <QuickEntries entries={visibleEntries} />

      {overviewQuery.isLoading ? (
        <HomeSkeleton />
      ) : overviewQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(overviewQuery.error, '加载总览失败')}
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : overview && reports ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="上架率"
              value={`${reports.listedRate.rate}%`}
              hint={`已上架 ${reports.listedRate.listed} / 共 ${reports.listedRate.total} 个智能体`}
              tone="success"
              icon={<Bot className="h-4 w-4" />}
            />
            <MetricCard
              label="按时收口率"
              value={`${reports.onTimeRate.rate}%`}
              hint={`按时 ${reports.onTimeRate.onTime} / 已收口 ${reports.onTimeRate.closed} 条链`}
              tone="info"
              icon={<Timer className="h-4 w-4" />}
            />
            <MetricCard
              label="平均收口时长"
              value={
                typeof reports.avgCloseHours === 'number' ? `${reports.avgCloseHours} h` : '—'
              }
              hint="按已收口链从创建到收口计算"
              tone="neutral"
              icon={<Clock className="h-4 w-4" />}
            />
            <MetricCard
              label="返工率"
              value={`${reports.reworkRate.rate}%`}
              hint={`发生返工 ${reports.reworkRate.reworked} / 共 ${reports.reworkRate.total} 条链`}
              tone={reports.reworkRate.reworked > 0 ? 'danger' : 'neutral'}
              icon={<RotateCcw className="h-4 w-4" />}
            />
            <MetricCard
              label="今日待处理"
              value={overview.todayPending}
              hint="收件箱待审批、退回、待签收与提及汇总"
              tone={overview.todayPending > 0 ? 'primary' : 'neutral'}
              to="/inbox"
              icon={<ListTodo className="h-4 w-4" />}
            />
            <MetricCard
              label="SLA 逾期"
              value={overview.slaOverdue}
              hint="按环节 SLA 实时计算，已到期尚未收口"
              tone={overview.slaOverdue > 0 ? 'danger' : 'neutral'}
              to="/reports"
              icon={<AlertTriangle className="h-4 w-4" />}
            />
            <ChainCountsCard counts={reports.chainCounts} className="sm:col-span-2" />
            <MetricCard
              label="域数量"
              value={overview.domainCount}
              hint="当前启用的业务域"
              tone="neutral"
              icon={<Layers className="h-4 w-4" />}
            />
            <MetricCard
              label="未读收件箱"
              value={overview.inboxUnread}
              hint={overview.inboxUnread > 0 ? '有未读待办待处理' : '暂无未读待办'}
              tone={overview.inboxUnread > 0 ? 'primary' : 'neutral'}
              to="/inbox"
              icon={<Inbox className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <Panel title="承接方分布" hint="按环节指派类型统计">
              <AssigneeSplitCard split={reports.assigneeSplit} />
            </Panel>
            <Panel title="按域分布" hint="环节总数与进行中数量" className="lg:col-span-2">
              <DomainBreakdown items={reports.byDomain} />
            </Panel>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Panel
              title="进行中 / 待签收链"
              hint="点击进入链详情"
              action={
                <Link to="/work" className="text-[12px] text-primary hover:underline">
                  全部环节
                </Link>
              }
            >
              <ActiveChainList chains={overview.activeChains} />
            </Panel>
            <Panel title="最近动态" hint="跨链回放时间线">
              <ActivityTimeline activities={overview.recentActivities} />
            </Panel>
          </div>
        </>
      ) : (
        <EmptyState
          title="暂无总览数据"
          description="还没有可统计的任务链与环节，创建第一条诉求后这里会展示跨域运转情况。"
          action={
            <Link to="/work" className="text-[13px] text-primary underline-offset-2 hover:underline">
              前往工作看板
            </Link>
          }
        />
      )}
    </div>
  );
};

export default HomePage;

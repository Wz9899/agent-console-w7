import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  History,
  Layers,
  ListTree,
  Undo2,
} from 'lucide-react';
import type {
  ActivityInfo,
  ChainDetailResponse,
  ChainStatus,
  IssueInfo,
} from '@shared/api.interface';
import { CHAIN_STATUS_LABELS } from '@shared/api.interface';
import { getChainDetail, getErrorMessage } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  CardShell,
  ChainStatusBadge,
  CodePlate,
  EmptyState,
  ErrorBlock,
  PageHeader,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { ACTIVITY_ACTION_LABELS } from '@client/src/pages/ChainDetail/chain-utils';
import { cn } from '@/lib/utils';
import {
  buildHandoverMoments,
  buildHandoverSnapshot,
  type HandoverMoment,
  type ReturnItem,
  type SnapshotIssue,
} from './handover-utils';

const HandoverSkeleton: React.FC = () => (
  <div className="space-y-4" aria-hidden>
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-16 w-full" />
    {[0, 1, 2, 3, 4].map((item: number) => (
      <div key={item} className="space-y-2 rounded-md border border-border bg-card p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    ))}
  </div>
);

const SectionCard: React.FC<{
  index: number;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ index, title, icon, children }) => (
  <CardShell className="space-y-3">
    <div className="flex items-center gap-2">
      <span className="tnum inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-[11px] font-semibold text-primary">
        {index}
      </span>
      <h2 className="font-display flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
        {icon}
        {title}
      </h2>
    </div>
    {children}
  </CardShell>
);

const chainStatusTone = (status: ChainStatus): string => {
  if (status === 'closed') return 'text-status-success';
  if (status === 'delivered') return 'text-status-warning';
  if (status === 'cancelled') return 'text-muted-foreground';
  return 'text-status-info';
};

const ReturnCard: React.FC<{ item: ReturnItem; historical?: boolean }> = ({
  item,
  historical = false,
}) => (
  <div className="rounded-md border border-border bg-background/60 p-3">
    <div className="flex flex-wrap items-center gap-2">
      {item.issueId ? (
        <Link to={`/issues/${item.issueId}`} className="inline-flex">
          <CodePlate code={item.issueCode} />
        </Link>
      ) : (
        <CodePlate code={item.issueCode} />
      )}
      <span className="min-w-0 flex-1 break-words text-[13px] font-medium text-foreground">
        {item.issueTitle}
      </span>
      <span
        className={cn(
          'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium',
          item.status === 'settled'
            ? 'border-status-success/50 bg-status-success/10 text-status-success'
            : 'border-status-danger/50 bg-status-danger/10 text-status-danger',
        )}
      >
        {item.status === 'settled' ? '已补齐' : '未补齐'}
      </span>
      {historical ? (
        <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          最近历史退回
        </span>
      ) : null}
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-muted-foreground">缺失项：</span>
      {item.missingItems.length > 0 ? (
        item.missingItems.map((missing: string) => (
          <span
            key={missing}
            className="rounded-[3px] border border-status-danger/40 bg-status-danger/5 px-1.5 py-0.5 text-[11px] font-medium text-status-danger"
          >
            {missing}
          </span>
        ))
      ) : (
        <span className="text-[12px] text-muted-foreground">待补</span>
      )}
    </div>
    <p className="mt-2 break-words text-[12px] text-muted-foreground">
      退回时间：
      <span className="tnum text-foreground">
        {item.returnedAt ? fmtDateTime(item.returnedAt) : '待补'}
      </span>
      <span className="mx-1.5">·</span>
      退回人：<span className="text-foreground">{item.returnedBy || '待补'}</span>
      {item.settledAt ? (
        <>
          <span className="mx-1.5">·</span>
          补齐时间：<span className="tnum text-foreground">{fmtDateTime(item.settledAt)}</span>
        </>
      ) : null}
    </p>
    <p className="mt-1 break-words text-[12px] text-muted-foreground">
      原文：{item.reasonRaw || '待补'}
    </p>
  </div>
);

const HandoverPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const chainId = id ?? '';
  const [selectedKey, setSelectedKey] = useState('current');
  const detailQuery = useQuery({
    queryKey: ['chain', chainId],
    queryFn: () => getChainDetail(chainId),
    enabled: chainId !== '',
  });
  const detail: ChainDetailResponse | undefined = detailQuery.data;
  const activities = useMemo<ActivityInfo[]>(() => detail?.activities ?? [], [detail]);
  const moments = useMemo<HandoverMoment[]>(
    () => buildHandoverMoments(activities),
    [activities],
  );
  const selectedMoment = useMemo<HandoverMoment>(
    () => moments.find((moment: HandoverMoment) => moment.key === selectedKey) ?? moments[0],
    [moments, selectedKey],
  );
  const snapshot = useMemo(
    () => (detail ? buildHandoverSnapshot(detail, selectedMoment) : null),
    [detail, selectedMoment],
  );

  if (!chainId) {
    return (
      <EmptyState
        icon={<History className="h-5 w-5" />}
        title="任务链不存在"
        description="链接缺少任务链编号，请从链详情进入。"
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/work">返回工作看板</Link>
          </Button>
        }
      />
    );
  }

  if (detailQuery.isLoading) {
    return <HandoverSkeleton />;
  }

  if (detailQuery.isError || !detail || !snapshot) {
    return (
      <ErrorBlock
        message={getErrorMessage(detailQuery.error, '加载交接一屏失败')}
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }

  const chain = detail.chain;
  const lastAction = snapshot.lastAction;
  const actionLabel = lastAction
    ? ACTIVITY_ACTION_LABELS[lastAction.action] ?? lastAction.action
    : '暂无动作';

  return (
    <div className="rise mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ml-2 h-7 gap-1 px-2 text-[12px] text-muted-foreground"
        >
          <Link to={`/chains/${chain.id}`}>
            <ArrowLeft className="h-3.5 w-3.5" />
            返回链详情
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline" className="gap-1.5">
            <Link to={`/panorama?chain=${chain.code}`}>
              <GitBranch className="h-4 w-4" />
              链全景图
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="gap-1.5">
            <Link to={`/reports?ledgerChain=${chain.code}#gate-ledger`}>
              <ArrowRight className="h-4 w-4" />
              门禁台账
            </Link>
          </Button>
        </div>
      </div>

      <PageHeader
        title="交接一屏"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <CodePlate code={chain.code} />
            <span>{chain.title}</span>
            <span className="text-[11px] text-muted-foreground">
              只读派生自链、环节、凭证与活动回放
            </span>
          </span>
        }
      />

      <CardShell className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium text-muted-foreground">时间点回看</span>
          {moments.map((moment: HandoverMoment) => (
            <button
              key={moment.key}
              type="button"
              aria-pressed={selectedMoment.key === moment.key}
              onClick={() => setSelectedKey(moment.key)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[12px] transition-colors',
                selectedMoment.key === moment.key
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:border-primary hover:bg-accent',
              )}
            >
              {moment.label}
            </button>
          ))}
        </div>
        <span className="tnum text-[11px] text-muted-foreground">
          {selectedMoment.kind === 'current'
            ? '当前状态'
            : `记录时刻：${selectedMoment.time ? fmtDateTime(selectedMoment.time) : '待补'}`}
        </span>
      </CardShell>

      <SectionCard index={1} title="这件事现在到哪一步" icon={<Clock className="h-4 w-4" />}>
        <div className="grid gap-3 sm:grid-cols-[150px_150px_1fr]">
          <div className="rounded-md border border-border bg-background/60 p-3">
            <p className="text-[11px] text-muted-foreground">环节进度</p>
            <p className="tnum mt-1 text-[24px] font-semibold leading-tight text-foreground">
              {snapshot.progressDone}/{snapshot.progressTotal}
            </p>
          </div>
          <div className="rounded-md border border-border bg-background/60 p-3">
            <p className="text-[11px] text-muted-foreground">链状态</p>
            <div className="mt-1.5 flex items-center gap-2">
              <ChainStatusBadge status={snapshot.chainStatus} />
              <span
                className={cn(
                  'text-[12px] font-medium',
                  chainStatusTone(snapshot.chainStatus),
                )}
              >
                {CHAIN_STATUS_LABELS[snapshot.chainStatus]}
              </span>
            </div>
          </div>
          <div className="rounded-md border border-border bg-background/60 p-3">
            <p className="text-[11px] text-muted-foreground">最后一次动作</p>
            {lastAction ? (
              <>
                <p className="mt-1 text-[12px] text-foreground">
                  <span className="font-medium">{lastAction.actorName}</span>
                  <span className="mx-1.5 text-muted-foreground">·</span>
                  <span className="tnum text-muted-foreground">
                    {fmtDateTime(lastAction.createdAt)}
                  </span>
                  <span className="mx-1.5 text-muted-foreground">·</span>
                  <span className="font-medium">{actionLabel}</span>
                </p>
                <p className="mt-1 line-clamp-2 break-words text-[11px] text-muted-foreground" title={lastAction.detail}>
                  {lastAction.detail}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[12px] text-muted-foreground">暂无动作记录</p>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard index={2} title="谁在等谁" icon={<ListTree className="h-4 w-4" />}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          {snapshot.waitSegments.map((segment, index) => (
            <React.Fragment key={segment.key}>
              {index > 0 ? (
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
              ) : null}
              {segment.issueId ? (
                <Link
                  to={`/issues/${segment.issueId}`}
                  className="rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-[12px] text-foreground transition-colors hover:border-primary hover:bg-accent"
                >
                  {segment.text}
                </Link>
              ) : (
                <span className="rounded-md border border-dashed border-border bg-muted/30 px-2.5 py-1.5 text-[12px] text-muted-foreground">
                  {segment.text}
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          等待关系按快照时刻的环节状态、前置依赖与承接方推导；点击任一环节可进入详情。
        </p>
      </SectionCard>

      <SectionCard index={3} title="哪一环被退回、缺什么" icon={<Undo2 className="h-4 w-4" />}>
        {snapshot.currentReturns.length > 0 ? (
          <div className="space-y-2">
            {snapshot.currentReturns.map((item: ReturnItem) => (
              <ReturnCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="rounded-md border border-status-success/40 bg-status-success/5 px-2.5 py-2 text-[12px] font-medium text-status-success">
              本轮无退回
            </p>
            {snapshot.latestHistoryReturn ? (
              <ReturnCard item={snapshot.latestHistoryReturn} historical />
            ) : (
              <p className="text-[12px] text-muted-foreground">暂无历史退回记录。</p>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard index={4} title="哪些版本已作废、为什么" icon={<Layers className="h-4 w-4" />}>
        {snapshot.currentVersion ? (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-[12px]">
            <span className="font-medium text-foreground">当前版本：</span>
            <span className="tnum font-semibold text-primary">{snapshot.currentVersion}</span>
            <span className="mx-1.5 text-muted-foreground">·</span>
            <span className="text-foreground">{snapshot.currentVersionStatus}</span>
          </div>
        ) : null}
        {snapshot.versions.length > 0 ? (
          <ul className="space-y-2">
            {snapshot.versions.map((version) => (
              <li
                key={version.version}
                className="rounded-md border border-border bg-background/60 p-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tnum rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                    {version.version}
                  </span>
                  <span
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      version.current
                        ? snapshot.currentVersionStatus === '现行版本'
                          ? 'border-status-success/50 bg-status-success/10 text-status-success'
                          : 'border-status-warning/50 bg-status-warning/10 text-status-warning'
                        : 'border-status-danger/40 bg-status-danger/5 text-status-danger',
                    )}
                  >
                    {version.current
                      ? snapshot.currentVersionStatus === '现行版本'
                        ? '现行版本'
                        : '返工中'
                      : '已作废'}
                  </span>
                  {version.linkText ? (
                    <span className="min-w-0 break-all font-mono text-[11px] text-muted-foreground">
                      {version.linkText}
                    </span>
                  ) : null}
                </div>
                {!version.current ? (
                  <p className="mt-1 break-words text-[12px] text-muted-foreground">
                    作废原因：{version.reason}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-muted-foreground">暂无版本作废记录。</p>
        )}
        <p className="text-[11px] text-muted-foreground">
          旧凭证仍可回看、未删除，仅不再作为当前验收依据。
        </p>
      </SectionCard>

      <SectionCard index={5} title="下一步该谁做什么" icon={<CheckCircle2 className="h-4 w-4" />}>
        <div className="rounded-md border border-primary/40 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary px-2.5 py-1 text-[12px] font-semibold text-primary-foreground">
              {snapshot.nextAction.action}
            </span>
            <span className="text-[13px] font-medium text-foreground">
              {snapshot.nextAction.actor}
            </span>
            {snapshot.nextAction.issueId ? (
              <Link
                to={`/issues/${snapshot.nextAction.issueId}`}
                className="text-[12px] text-primary hover:underline"
              >
                {snapshot.nextAction.issueCode} 查看环节
              </Link>
            ) : null}
            {snapshot.nextAction.done ? (
              <span className="rounded-full border border-status-success/50 bg-status-success/10 px-2 py-0.5 text-[11px] font-medium text-status-success">
                已完成
              </span>
            ) : null}
          </div>
          <p className="mt-2 break-words text-[12px] text-muted-foreground">
            依据：{snapshot.nextAction.basis}
          </p>
        </div>
      </SectionCard>

      {detailQuery.isFetching ? (
        <p className="text-[11px] text-muted-foreground">正在刷新链回放数据…</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm" variant="outline" className="gap-1.5">
          <Link to={`/chains/${chain.id}`}>
            <Layers className="h-4 w-4" />
            返回链详情
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline" className="gap-1.5">
          <Link to={`/panorama?chain=${chain.code}`}>
            <GitBranch className="h-4 w-4" />
            查看链全景图
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default HandoverPage;

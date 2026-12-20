import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  History,
  Layers,
  Link2,
  PackageCheck,
  ShieldAlert,
  Undo2,
} from 'lucide-react';
import type {
  ChainDetailResponse,
  EvidenceItem,
  IssueInfo,
} from '@shared/api.interface';
import {
  acceptChain,
  getChainDetail,
  getErrorMessage,
  getMe,
  reworkChain,
} from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  CardShell,
  ChainStatusBadge,
  CodePlate,
  EmptyState,
  ErrorBlock,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { cn } from '@/lib/utils';
import { ActivityTimeline } from './ActivityTimeline';
import { IssueStageCard } from './IssueStageCard';
import { ReworkDialog } from './ReworkDialog';
import {
  BREAKPOINT_LABELS,
  estimateChainEta,
  getIssueBreakpoint,
  isNotFoundError,
  SOURCE_LABELS,
} from './chain-utils';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const ChainDetailSkeleton: React.FC = () => (
  <div className="mx-auto max-w-5xl space-y-4" aria-hidden>
    <Skeleton className="h-6 w-24" />
    <div className="rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-14" />
      </div>
      <Skeleton className="mt-2 h-7 w-2/3" />
      <Skeleton className="mt-2 h-4 w-1/2" />
      <div className="mt-3 flex flex-wrap gap-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="mt-3 h-1.5 w-full max-w-md" />
    </div>
    <div className="rounded-md border border-border bg-card p-4">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="mt-2 h-4 w-full" />
      <Skeleton className="mt-1.5 h-4 w-3/4" />
    </div>
    <div className="space-y-3">
      {[0, 1, 2].map((item: number) => (
        <div key={item} className="flex gap-3">
          <Skeleton className="h-6 w-6 shrink-0 rounded-full" />
          <div className="flex-1 rounded-md border border-border bg-card p-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-2 h-4 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

const ChainDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const chainId = id ?? '';
  const queryClient = useQueryClient();
  const [reworkOpen, setReworkOpen] = useState<boolean>(false);

  const detailQuery = useQuery({
    queryKey: ['chain', chainId],
    queryFn: () => getChainDetail(chainId),
    enabled: chainId !== '',
  });
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const { effectivePermissions, effectiveRole, guardWrite } = useRolePreview();

  const invalidateAll = (): void => {
    queryClient.invalidateQueries({ queryKey: ['chain', chainId] });
    queryClient.invalidateQueries({ queryKey: ['chains'] });
    queryClient.invalidateQueries({ queryKey: ['issues'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['inbox'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
  };

  const acceptMutation = useMutation({
    mutationFn: (targetId: string) => acceptChain(targetId),
    retry: false,
    onSuccess: (data: ChainDetailResponse) => {
      queryClient.setQueryData(['chain', chainId], data);
      invalidateAll();
      toast.success('已签收成品，任务链收口');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '签收失败，请稍后重试'));
    },
  });

  const reworkMutation = useMutation({
    mutationFn: (payload: { issueId: string; reason: string }) =>
      reworkChain(chainId, payload.issueId, payload.reason),
    retry: false,
    onSuccess: (data: ChainDetailResponse) => {
      queryClient.setQueryData(['chain', chainId], data);
      invalidateAll();
      setReworkOpen(false);
      toast.success('已发起返工，下游环节已级联作废');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '返工失败，请稍后重试'));
    },
  });

  const detail = detailQuery.data;
  const issues = useMemo<IssueInfo[]>(() => {
    const list = detail?.chain.issues ?? [];
    return [...list].sort((a: IssueInfo, b: IssueInfo) => a.seq - b.seq);
  }, [detail]);
  const codeById = useMemo<Map<string, string>>(() => {
    const map = new Map<string, string>();
    issues.forEach((issue: IssueInfo) => map.set(issue.id, issue.code));
    return map;
  }, [issues]);

  const handleReworkOpenChange = (open: boolean): void => {
    setReworkOpen(open);
    if (open) reworkMutation.reset();
  };

  if (!chainId) {
    return (
      <EmptyState
        title="任务链不存在"
        description="链接缺少任务链编号，请从工作看板进入。"
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/work">返回工作看板</Link>
          </Button>
        }
      />
    );
  }

  if (detailQuery.isLoading) {
    return <ChainDetailSkeleton />;
  }

  if (detailQuery.isError) {
    const notFound =
      isNotFoundError(detailQuery.error) ||
      getErrorMessage(detailQuery.error, '').includes('不存在');
    if (notFound) {
      return (
        <EmptyState
          title="任务链不存在"
          description="该任务链可能已被删除，或当前账号无权查看。"
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/work">返回工作看板</Link>
            </Button>
          }
        />
      );
    }
    return (
      <ErrorBlock
        message={getErrorMessage(detailQuery.error, '任务链加载失败')}
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }

  const chain = detail?.chain;
  if (!detail || !chain) {
    return (
      <EmptyState
        title="任务链不存在"
        description="没有找到对应的任务链数据。"
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/work">返回工作看板</Link>
          </Button>
        }
      />
    );
  }

  const permissions = effectivePermissions ?? detail.permissions;
  const isRequester =
    effectiveRole === 'requester' && meQuery.data?.member.id === chain.requesterId;
  const canActOnDelivery = permissions.canManage || isRequester;
  const canAccept = chain.status === 'delivered' && canActOnDelivery;
  const canRework =
    (chain.status === 'delivered' || chain.status === 'closed') && canActOnDelivery;
  const progressPercent =
    chain.progress.total > 0
      ? Math.round((chain.progress.done / chain.progress.total) * 100)
      : 0;
  const breakpoints = issues.filter((issue: IssueInfo) => getIssueBreakpoint(issue) !== null);
  const nextOpen = issues.find(
    (issue: IssueInfo) => issue.status !== 'done' && issue.status !== 'cancelled',
  );
  const eta = estimateChainEta(issues, chain);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ml-2 h-7 gap-1 px-2 text-[12px] text-muted-foreground"
        >
          <Link to="/work">
            <ArrowLeft className="h-3.5 w-3.5" />
            返回工作看板
          </Link>
        </Button>
      </div>

      <CardShell className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <CodePlate code={chain.code} />
              <ChainStatusBadge status={chain.status} />
              {chain.overdue ? (
                <span className="inline-flex items-center rounded-full border border-status-danger/40 bg-status-danger/10 px-2 py-0.5 text-[11px] font-medium text-status-danger">
                  SLA 已逾期
                </span>
              ) : null}
            </div>

            <h1 className="font-display break-words text-2xl font-bold leading-tight text-foreground">
              {chain.title}
            </h1>
            {chain.description ? (
              <p className="break-words text-[13px] text-muted-foreground">
                {chain.description}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
              <span>
                进度{' '}
                <span className="tnum font-medium text-foreground">
                  {chain.progress.done}/{chain.progress.total}
                </span>
              </span>
              <span>来源：{SOURCE_LABELS[chain.source] ?? chain.source}</span>
              <span>提单人：{chain.requesterName}</span>
              <span>
                SLA：
                <span
                  className={cn(
                    'tnum',
                    chain.overdue ? 'font-medium text-status-danger' : 'text-foreground',
                  )}
                >
                  {fmtDateTime(chain.slaDueAt)}
                </span>
              </span>
              <span>
                {eta.label}：
                <span
                  className={cn(
                    'tnum',
                    eta.overdue ? 'font-medium text-status-danger' : 'text-foreground',
                  )}
                >
                  {eta.at ? fmtDateTime(eta.at.toISOString()) : '待计算'}
                  {eta.overdue && eta.at ? '（已超期）' : ''}
                </span>
              </span>
              <span>
                创建：<span className="tnum">{fmtDateTime(chain.createdAt)}</span>
              </span>
            </div>

            <div
              className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="环节完成进度"
              aria-valuemin={0}
              aria-valuemax={chain.progress.total}
              aria-valuenow={chain.progress.done}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to={`/chains/${chain.id}/handover`}>
                <History className="h-4 w-4" />
                交接给同事
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to={`/reports?ledgerChain=${chain.code}#gate-ledger`}>
                <ShieldAlert className="h-4 w-4" />
                门禁台账
              </Link>
            </Button>
            {canAccept ? (
              <Button
                size="sm"
                className="gap-1.5"
                disabled={acceptMutation.isPending}
                onClick={() => {
                  if (!guardWrite()) return;
                  acceptMutation.mutate(chainId);
                }}
              >
                <PackageCheck className="h-4 w-4" />
                {acceptMutation.isPending ? '签收中...' : '签收成品'}
              </Button>
            ) : null}
            {canRework ? (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={reworkMutation.isPending}
                onClick={() => handleReworkOpenChange(true)}
              >
                <Undo2 className="h-4 w-4" />
                发起返工
              </Button>
            ) : null}
          </div>
        </div>
      </CardShell>

      <CardShell>
        <h2 className="font-display mb-2 flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <AlertTriangle className="h-4 w-4" />
          断点与卡点
        </h2>
        {breakpoints.length > 0 ? (
          <p className="mb-2 rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-1.5 text-[12px] font-medium text-foreground">
            当前卡在：
            <span className="tnum">
              {breakpoints
                .map((issue: IssueInfo) => {
                  const kind = getIssueBreakpoint(issue);
                  return `第 ${issue.seq} 环（${issue.code} · ${kind ? BREAKPOINT_LABELS[kind] : '断点'}）`;
                })
                .join('；')}
            </span>
          </p>
        ) : null}
        {breakpoints.length > 0 ? (
          <ul className="space-y-1.5">
            {breakpoints.map((issue: IssueInfo) => {
              const kind = getIssueBreakpoint(issue);
              if (!kind) return null;
              return (
                <li key={issue.id}>
                  <Link
                    to={`/issues/${issue.id}`}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-2 text-[12px] transition-colors hover:border-primary hover:bg-accent"
                  >
                    <CodePlate code={issue.code} />
                    <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-card px-2 py-0.5 text-[11px] font-medium text-status-warning">
                      断点 · {BREAKPOINT_LABELS[kind]}
                    </span>
                    <span className="min-w-0 flex-1 break-words font-medium text-foreground">
                      {issue.title}
                    </span>
                    <span className="text-[11px] text-muted-foreground">第 {issue.seq} 环</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            当前无等审批 / 等日志 / 等人补料 / 等上游卡点
            {nextOpen ? `，下一环：${nextOpen.code} ${nextOpen.title}` : '。'}
          </p>
        )}
      </CardShell>

      <CardShell>
        <h2 className="font-display mb-2 flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <FileText className="h-4 w-4" />
          结论与证据
        </h2>
        {chain.conclusion ? (
          <p className="break-words text-[13px] leading-relaxed text-foreground">
            {chain.conclusion}
          </p>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            成品尚未交付，暂无结论与证据。
          </p>
        )}
        {chain.evidence.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {chain.evidence.map((item: EvidenceItem, index: number) => (
              <li
                key={`${item.name}-${index}`}
                className="rounded-md border border-border bg-background/60 px-2.5 py-2"
              >
                <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  <span className="font-medium text-foreground">{item.name}</span>
                  {/^https?:\/\//.test(item.url) ? (
                    <UniversalLink
                      to={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 break-all text-status-info hover:underline"
                    >
                      <Link2 className="h-3 w-3 shrink-0" />
                      {item.url}
                    </UniversalLink>
                  ) : item.url ? (
                    <span className="tnum break-all text-status-info">{item.url}</span>
                  ) : null}
                </div>
                {item.note ? (
                  <p className="mt-0.5 break-words text-[12px] text-muted-foreground">
                    {item.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardShell>

      <section aria-label="环节阶段">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
            <Layers className="h-4 w-4" />
            环节阶段
          </h2>
          <span className="tnum text-[11px] text-muted-foreground">
            {issues.length} 个环节
          </span>
        </div>
        {issues.length === 0 ? (
          <EmptyState
            title="暂无环节"
            description="该任务链下还没有环节工单。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/work">前往工作看板</Link>
              </Button>
            }
          />
        ) : (
          <ol>
            {issues.map((issue: IssueInfo, index: number) => (
              <IssueStageCard
                key={issue.id}
                issue={issue}
                dependsOnCodes={issue.dependsOn.map(
                  (depId: string) => codeById.get(depId) ?? depId,
                )}
                isLast={index === issues.length - 1}
              />
            ))}
          </ol>
        )}
      </section>

      <ActivityTimeline activities={detail.activities} />

      <ReworkDialog
        open={reworkOpen}
        onOpenChange={handleReworkOpenChange}
        issues={issues}
        submitting={reworkMutation.isPending}
        error={reworkMutation.isError ? getErrorMessage(reworkMutation.error) : null}
        onSubmit={(issueId: string, reason: string) => {
          if (!guardWrite()) return;
          reworkMutation.mutate({ issueId, reason });
        }}
      />
    </div>
  );
};

export default ChainDetailPage;

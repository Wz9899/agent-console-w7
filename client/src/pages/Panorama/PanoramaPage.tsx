import React, { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  GitBranch,
  History,
  Layers,
} from 'lucide-react';
import type {
  ChainDetailResponse,
  ChainInfo,
  IssueInfo,
} from '@shared/api.interface';
import { getChainDetail, getErrorMessage, listChains } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  CardShell,
  CodePlate,
  EmptyState,
  ErrorBlock,
  PageHeader,
  fmtDateTime,
} from '@client/src/components/console/shared';
import {
  BREAKPOINT_LABELS,
  estimateChainEta,
  getIssueBreakpoint,
} from '@client/src/pages/ChainDetail/chain-utils';
import { cn } from '@/lib/utils';
import {
  buildPanoramaLayout,
  getCredentialProgress,
  getDwellLabel,
  getLatestReworkVoidInfo,
  getStatusLabel,
  PANORAMA_CARD,
  PANORAMA_STATUS_META,
  PANORAMA_STATUS_ORDER,
  toPanoramaStatus,
} from './panorama-utils';

const DEFAULT_CHAIN_CODE = 'CH-0008';

const PanoramaSkeleton: React.FC = () => (
  <div className="space-y-4" aria-hidden>
    <Skeleton className="h-8 w-48" />
    <div className="rounded-md border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-8 w-44" />
      </div>
      <div className="mt-4 flex gap-6 overflow-hidden">
        {[0, 1, 2, 3].map((item: number) => (
          <Skeleton key={item} className="h-40 w-56 shrink-0" />
        ))}
      </div>
    </div>
  </div>
);

const PANORAMA_LINK =
  'rounded-md border border-border bg-card px-3 py-2 transition-colors hover:border-primary hover:bg-accent';

const PanoramaPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const chainsQuery = useQuery({ queryKey: ['chains'], queryFn: listChains });
  const chains: ChainInfo[] = chainsQuery.data ?? [];
  const requestedCode = searchParams.get('chain') ?? '';

  const selectedChain = useMemo<ChainInfo | undefined>(() => {
    if (chains.length === 0) return undefined;
    const byRequested = chains.find((chain: ChainInfo) => chain.code === requestedCode);
    if (byRequested) return byRequested;
    return chains.find((chain: ChainInfo) => chain.code === DEFAULT_CHAIN_CODE) ?? chains[0];
  }, [chains, requestedCode]);

  const detailQuery = useQuery({
    queryKey: ['chain', selectedChain?.id ?? ''],
    queryFn: () => getChainDetail(selectedChain?.id ?? ''),
    enabled: !!selectedChain,
  });
  const detail: ChainDetailResponse | undefined = detailQuery.data;
  const chain = detail?.chain;
  const issues = useMemo<IssueInfo[]>(() => chain?.issues ?? [], [chain]);

  const layout = useMemo(() => buildPanoramaLayout(issues), [issues]);
  const reworkVoid = useMemo(
    () => getLatestReworkVoidInfo(detail?.activities ?? []),
    [detail],
  );
  const eta = useMemo(
    () => (chain ? estimateChainEta(issues, chain) : null),
    [chain, issues],
  );
  const stuckIds = useMemo<Set<string>>(() => {
    const ids = new Set<string>();
    issues.forEach((issue: IssueInfo) => {
      if (getIssueBreakpoint(issue) !== null) ids.add(issue.id);
    });
    return ids;
  }, [issues]);

  const handleChainChange = (nextCode: string): void => {
    const params = new URLSearchParams(searchParams);
    params.set('chain', nextCode);
    setSearchParams(params, { replace: true });
  };

  if (chainsQuery.isLoading) {
    return (
      <div className="rise space-y-4">
        <PageHeader
          title="链全景图"
          subtitle="一屏看清整条链的走向、状态与卡点，点击节点进入环节详情。"
        />
        <PanoramaSkeleton />
      </div>
    );
  }

  if (chainsQuery.isError) {
    return (
      <ErrorBlock
        message={getErrorMessage(chainsQuery.error, '加载任务链列表失败')}
        onRetry={() => {
          void chainsQuery.refetch();
        }}
      />
    );
  }

  if (!selectedChain) {
    return (
      <EmptyState
        icon={<GitBranch className="h-5 w-5" />}
        title="暂无可查看的任务链"
        description="当前账号可见范围内还没有任务链。"
        action={
          <Button asChild size="sm" variant="outline">
            <Link to="/work">前往工作看板</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="链全景图"
        subtitle="一屏看清整条链的走向、状态与卡点，点击节点进入环节详情。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="panorama-chain-select" className="text-[12px] text-muted-foreground">
              切换任务链
            </label>
            <Select value={selectedChain.code} onValueChange={handleChainChange}>
              <SelectTrigger
                id="panorama-chain-select"
                size="sm"
                aria-label="切换任务链"
                className="h-8 w-64 max-w-72 text-[12px]"
              >
                <SelectValue placeholder="选择任务链" />
              </SelectTrigger>
              <SelectContent>
                {chains.map((item: ChainInfo) => (
                  <SelectItem key={item.id} value={item.code}>
                    {item.code} · {item.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      {detailQuery.isLoading ? (
        <PanoramaSkeleton />
      ) : detailQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(detailQuery.error, '加载链全景失败')}
          onRetry={() => {
            void detailQuery.refetch();
          }}
        />
      ) : !chain ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="暂无全景数据"
          description="该任务链下还没有可展示的环节。"
        />
      ) : (
        <>
          <CardShell className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CodePlate code={chain.code} />
                  <h2 className="font-display break-words text-[18px] font-bold leading-tight text-foreground">
                    {chain.title}
                  </h2>
                </div>
                <p className="text-[12px] text-muted-foreground">
                  共 <span className="tnum text-foreground">{issues.length}</span> 个环节 · 进度{' '}
                  <span className="tnum text-foreground">
                    {chain.progress.done}/{chain.progress.total}
                  </span>
                  {stuckIds.size > 0 ? (
                    <span className="ml-2 text-status-danger">当前 {stuckIds.size} 个卡点</span>
                  ) : (
                    <span className="ml-2">当前无卡点</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {chain.status === 'closed' ? '收口时间' : '预计收口'}：
                  <span
                    className={cn(
                      'tnum font-medium',
                      eta?.overdue ? 'text-status-danger' : 'text-foreground',
                    )}
                  >
                    {eta?.at ? fmtDateTime(eta.at.toISOString()) : '待补'}
                  </span>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div
                className="relative mx-auto"
                style={{ width: layout.width, height: layout.height, minWidth: layout.width }}
              >
                <svg
                  width={layout.width}
                  height={layout.height}
                  className="pointer-events-none absolute inset-0"
                  aria-hidden
                >
                  <defs>
                    <marker
                      id="panorama-arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="7"
                      markerHeight="7"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" className="fill-muted-foreground/70" />
                    </marker>
                  </defs>
                  {layout.edges.map((edge) => (
                    <path
                      key={`${edge.fromId}-${edge.toId}`}
                      d={edge.path}
                      fill="none"
                      stroke="currentColor"
                      className="text-muted-foreground/45"
                      strokeWidth="1.5"
                      markerEnd="url(#panorama-arrow)"
                    />
                  ))}
                </svg>

                {layout.nodes.map((node) => {
                  const issue = node.issue;
                  const statusKey = toPanoramaStatus(issue.status);
                  const statusMeta = PANORAMA_STATUS_META[statusKey];
                  const progress = getCredentialProgress(issue);
                  const breakpoint = getIssueBreakpoint(issue);
                  const stuck = stuckIds.has(issue.id);
                  const voided = !!reworkVoid?.cascadedIds.includes(issue.id);
                  const voidedReason = voided
                    ? `${reworkVoid?.detail ?? '返工级联作废'}${
                        issue.status === 'done' ? '（后续已重新收口）' : ''
                      }`
                    : '';
                  return (
                    <Link
                      key={issue.id}
                      to={`/issues/${issue.id}`}
                      title={voided ? `作废原因：${voidedReason}` : undefined}
                      aria-label={`查看环节 ${issue.code} ${issue.title}`}
                      className={cn(
                        'absolute flex flex-col rounded-md border bg-card p-3 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-md',
                        statusMeta.nodeClass,
                        voided && 'border-dashed opacity-70',
                        stuck && 'ring-2 ring-status-danger ring-offset-1 ring-offset-background',
                      )}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: PANORAMA_CARD.width,
                        height: PANORAMA_CARD.height,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <CodePlate code={`L${issue.seq}`} />
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                              statusMeta.badgeClass,
                            )}
                          >
                            <i className={cn('inline-block h-1.5 w-1.5 rounded-full', statusMeta.dotClass)} />
                            {getStatusLabel(issue.status)}
                          </span>
                        </div>
                        {voided ? (
                          <span className="shrink-0 rounded-full border border-border bg-card/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            返工作废
                          </span>
                        ) : null}
                      </div>

                      <h3 className="font-display mt-2 line-clamp-2 text-[14px] font-semibold leading-snug text-foreground">
                        {issue.title}
                      </h3>

                      <p className="mt-1 truncate text-[12px] text-muted-foreground">
                        承接方：
                        <span className="font-medium text-foreground">
                          {issue.assigneeLabel || '未指派'}
                        </span>
                      </p>

                      <div className="mt-auto grid grid-cols-2 gap-2 pt-2 text-[11px] text-muted-foreground">
                        <div className="rounded-[4px] border border-border/70 bg-card/70 px-2 py-1.5">
                          <span className="block text-[10px] text-muted-foreground">凭证进度</span>
                          <span className="tnum font-semibold text-foreground">
                            {progress.total > 0
                              ? `已提交 ${progress.submitted}/${progress.total}`
                              : '无需凭证'}
                          </span>
                        </div>
                        <div className="rounded-[4px] border border-border/70 bg-card/70 px-2 py-1.5">
                          <span className="block text-[10px] text-muted-foreground">停留时长</span>
                          <span className="tnum font-semibold text-foreground">
                            {getDwellLabel(issue)}
                          </span>
                        </div>
                      </div>

                      {stuck ? (
                        <span className="absolute -top-2.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-status-danger bg-card px-2 py-0.5 text-[10px] font-semibold text-status-danger shadow-xs">
                          <AlertTriangle className="h-3 w-3" />
                          卡在此处 · {breakpoint ? BREAKPOINT_LABELS[breakpoint] : '断点'}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-background/50 px-3 py-2">
              <span className="text-[11px] font-medium text-muted-foreground">状态图例</span>
              {PANORAMA_STATUS_ORDER.map((key) => {
                const meta = PANORAMA_STATUS_META[key];
                return (
                  <span key={key} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <i className={cn('inline-block h-2.5 w-2.5 rounded-sm border', meta.nodeClass)} />
                    {meta.label}
                  </span>
                );
              })}
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <i className="inline-block h-2.5 w-3 rounded-sm border border-dashed border-muted-foreground bg-muted/40" />
                返工级联作废
              </span>
            </div>
          </CardShell>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" className="gap-1.5">
              <Link to={`/chains/${chain.id}/handover`}>
                <History className="h-4 w-4" />
                交接给同事
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to={`/chains/${chain.id}`}>
                <Layers className="h-4 w-4" />
                查看链详情
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to={`/reports?ledgerChain=${chain.code}#gate-ledger`}>
                <ArrowRight className="h-4 w-4" />
                查看该链门禁台账
              </Link>
            </Button>
            <p className="text-[11px] text-muted-foreground">
              全景图只读派生自链、环节、凭证与活动回放；缺失字段显示「待补」。
            </p>
          </div>
        </>
      )}
    </div>
  );
};

export default PanoramaPage;

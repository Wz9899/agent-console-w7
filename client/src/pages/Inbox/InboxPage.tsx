import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Inbox as InboxIcon,
  ShieldCheck,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  INBOX_BATCH_ACTION_LABELS,
  type InboxBatchAction,
  type InboxItem,
  type IssueBatchResult,
} from '@shared/api.interface';
import {
  batchInbox,
  getErrorMessage,
  getInbox,
  markInboxRead,
} from '@client/src/api/console';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  EmptyState,
  ErrorBlock,
  PageHeader,
  fmtDateTime,
  fmtRelative,
} from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@/lib/utils';

type InboxKind = InboxItem['kind'];

interface KindMeta {
  label: string;
  badgeClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const KIND_META: Record<InboxKind, KindMeta> = {
  approval: {
    label: '待审批',
    badgeClass: 'border-status-warning/50 bg-status-warning/10 text-status-warning',
    Icon: ShieldCheck,
  },
  rejected: {
    label: '被退回',
    badgeClass: 'border-status-danger/50 bg-status-danger/10 text-status-danger',
    Icon: Undo2,
  },
  accept: {
    label: '待签收',
    badgeClass: 'border-status-info/50 bg-status-info/10 text-status-info',
    Icon: ClipboardCheck,
  },
  mention: {
    label: '被提及',
    badgeClass: 'border-primary/50 bg-primary/10 text-primary',
    Icon: AtSign,
  },
  overdue: {
    label: '逾期',
    badgeClass: 'border-status-danger/50 bg-status-danger/10 text-status-danger',
    Icon: AlertTriangle,
  },
};

const KIND_OPTIONS: InboxKind[] = ['approval', 'rejected', 'accept', 'mention', 'overdue'];

const targetPath = (item: InboxItem): string =>
  item.issueId ? `/issues/${item.issueId}` : `/chains/${item.chainId}`;

const InboxRow: React.FC<{
  item: InboxItem;
  selected: boolean;
  onToggle: (id: string, checked: boolean) => void;
}> = ({ item, selected, onToggle }) => {
  const meta = KIND_META[item.kind];
  const Icon = meta.Icon;
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-md border border-border bg-card px-3 py-3 shadow-xs transition-colors hover:bg-accent/40',
        selected && 'border-l-[3px] border-l-primary bg-primary/5 hover:bg-primary/10',
      )}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={(value) => onToggle(item.id, value === true)}
        aria-label={`选择待办 ${item.title}`}
        className="mt-1"
      />
      <Link
        to={targetPath(item)}
        className="group flex min-w-0 flex-1 items-start gap-3 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
            meta.badgeClass,
          )}
        >
          <Icon className="h-3.5 w-3.5" />
          {meta.label}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[14px] font-medium leading-snug text-foreground transition-colors group-hover:text-primary">
            {item.title}
          </span>
          {item.description ? (
            <span className="mt-0.5 line-clamp-2 block break-words text-[13px] text-muted-foreground">
              {item.description}
            </span>
          ) : null}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span className="tnum">{fmtRelative(item.createdAt)}</span>
            <span aria-hidden>·</span>
            <span className="tnum">{fmtDateTime(item.createdAt)}</span>
            <span className="ml-auto">{item.issueId ? '环节' : '链'}</span>
          </span>
        </span>
        <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
      </Link>
    </div>
  );
};

const InboxSkeleton: React.FC = () => (
  <div className="space-y-2">
    {Array.from({ length: 6 }).map((_: unknown, i: number) => (
      <div
        key={i}
        className="flex items-start gap-3 rounded-md border border-border bg-card px-3 py-3 shadow-xs"
      >
        <Skeleton className="mt-0.5 h-4 w-4" />
        <Skeleton className="h-5 w-16 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full max-w-md" />
          <Skeleton className="h-3 w-36" />
        </div>
        <Skeleton className="mt-1 h-4 w-4" />
      </div>
    ))}
  </div>
);

const InboxPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { effectivePermissions, effectiveRole, guardWrite } = useRolePreview();
  const canApprove: boolean = effectivePermissions?.canApprove === true;
  const canAccept: boolean = effectiveRole === 'requester' || effectiveRole === 'admin';
  const [kindFilter, setKindFilter] = useState<'all' | InboxKind>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [results, setResults] = useState<IssueBatchResult[]>([]);
  const inboxQuery = useQuery({ queryKey: ['inbox'], queryFn: getInbox });

  const markReadMutation = useMutation({
    mutationFn: markInboxRead,
    retry: false,
    onSuccess: () => {
      toast.success('已全部标为已读');
      void queryClient.invalidateQueries({ queryKey: ['inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '标记已读失败，请稍后重试'));
    },
  });

  const batchMutation = useMutation({
    mutationFn: (payload: { itemIds: string[]; action: InboxBatchAction }) =>
      batchInbox(payload),
    retry: false,
    onSuccess: (data: IssueBatchResult[]) => {
      setResults(data);
      setSelectedIds([]);
      const failed = data.filter((item) => !item.ok).length;
      if (failed === 0) toast.success(`已处理 ${data.length} 条待办`);
      else toast.warning(`已处理 ${data.length - failed} 条，${failed} 条失败`);
      void queryClient.invalidateQueries({ queryKey: ['inbox'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
      void queryClient.invalidateQueries({ queryKey: ['issues'] });
      void queryClient.invalidateQueries({ queryKey: ['chains'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '批量处理失败，请稍后重试'));
    },
  });

  const items: InboxItem[] = inboxQuery.data?.items ?? [];
  const unreadCount: number = inboxQuery.data?.unreadCount ?? 0;
  const loading: boolean = inboxQuery.isLoading;

  const visibleItems: InboxItem[] = useMemo(
    () =>
      kindFilter === 'all'
        ? items
        : items.filter((item: InboxItem) => item.kind === kindFilter),
    [items, kindFilter],
  );

  const selectedItems: InboxItem[] = useMemo(() => {
    const set = new Set(selectedIds);
    return visibleItems.filter((item: InboxItem) => set.has(item.id));
  }, [visibleItems, selectedIds]);

  const approvalIds = selectedItems
    .filter((item: InboxItem) => item.kind === 'approval')
    .map((item: InboxItem) => item.id);
  const acceptIds = selectedItems
    .filter((item: InboxItem) => item.kind === 'accept')
    .map((item: InboxItem) => item.id);
  const dismissIds = selectedItems
    .filter((item: InboxItem) => item.kind !== 'approval' && item.kind !== 'accept')
    .map((item: InboxItem) => item.id);

  const allVisibleSelected =
    visibleItems.length > 0 &&
    visibleItems.every((item: InboxItem) => selectedIds.includes(item.id));

  const handleToggle = (id: string, checked: boolean): void => {
    setSelectedIds((prev: string[]) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((itemId: string) => itemId !== id);
    });
  };

  const handleToggleAll = (checked: boolean): void => {
    const visibleIds = visibleItems.map((item: InboxItem) => item.id);
    setSelectedIds((prev: string[]) => {
      if (checked) return Array.from(new Set([...prev, ...visibleIds]));
      return prev.filter((id: string) => !visibleIds.includes(id));
    });
  };

  const runBatch = (action: InboxBatchAction): void => {
    if (!guardWrite()) return;
    let ids: string[] = [];
    if (action === 'approve' || action === 'reject') ids = approvalIds;
    else if (action === 'accept') ids = acceptIds;
    else ids = dismissIds;
    if (ids.length === 0) return;
    setResults([]);
    batchMutation.mutate({ itemIds: ids, action });
  };

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="收件箱"
        subtitle={loading ? undefined : `未读 ${unreadCount} 条 · 共 ${items.length} 条待办`}
        actions={
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (!guardWrite()) return;
              markReadMutation.mutate();
            }}
            disabled={loading || unreadCount === 0 || markReadMutation.isPending}
          >
            <CheckCheck className="h-4 w-4" />
            {markReadMutation.isPending ? '标记中…' : '全部标为已读'}
          </Button>
        }
      />

      {inboxQuery.isLoading ? (
        <InboxSkeleton />
      ) : inboxQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(inboxQuery.error, '加载收件箱失败')}
          onRetry={() => void inboxQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="暂无待办"
          description="当前没有待审批、被退回、待签收或被提及的事项，可前往工作看板查看全部环节并继续处理。"
          icon={<InboxIcon className="h-5 w-5" />}
          action={
            <Button asChild size="sm">
              <Link to="/work">前往工作看板</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground">
              <Checkbox
                checked={allVisibleSelected}
                onCheckedChange={(value) => handleToggleAll(value === true)}
                aria-label="全选当前待办"
              />
              全选当前
            </label>
            <Select
              value={kindFilter}
              onValueChange={(value: string) =>
                setKindFilter(
                  KIND_OPTIONS.includes(value as InboxKind) ? (value as InboxKind) : 'all',
                )
              }
            >
              <SelectTrigger className="h-8 w-[132px] text-[12px]" aria-label="按类型筛选待办">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                {KIND_OPTIONS.map((kind: InboxKind) => (
                  <SelectItem key={kind} value={kind}>
                    {KIND_META[kind].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tnum text-[11px] text-muted-foreground">
              已选 {selectedItems.length} 条
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {canApprove ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[12px]"
                    disabled={approvalIds.length === 0 || batchMutation.isPending}
                    onClick={() => runBatch('approve')}
                  >
                    {INBOX_BATCH_ACTION_LABELS.approve}（{approvalIds.length}）
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 border-status-danger/50 px-2 text-[12px] text-status-danger"
                    disabled={approvalIds.length === 0 || batchMutation.isPending}
                    onClick={() => runBatch('reject')}
                  >
                    {INBOX_BATCH_ACTION_LABELS.reject}（{approvalIds.length}）
                  </Button>
                </>
              ) : null}
              {canAccept ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[12px]"
                  disabled={acceptIds.length === 0 || batchMutation.isPending}
                  onClick={() => runBatch('accept')}
                >
                  {INBOX_BATCH_ACTION_LABELS.accept}（{acceptIds.length}）
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[12px]"
                disabled={dismissIds.length === 0 || batchMutation.isPending}
                onClick={() => runBatch('dismiss')}
              >
                {INBOX_BATCH_ACTION_LABELS.dismiss}（{dismissIds.length}）
              </Button>
            </div>
          </div>

          {results.length > 0 ? (
            <section
              aria-label="批量处理结果"
              className="rounded-md border border-border bg-card p-2.5"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h2 className="font-display text-[13px] font-bold text-foreground">
                  批量处理结果
                </h2>
                <button
                  type="button"
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                  onClick={() => setResults([])}
                >
                  关闭
                </button>
              </div>
              <ul className="space-y-1">
                {results.map((result: IssueBatchResult, index: number) => (
                  <li
                    key={`${result.issueId}-${index}`}
                    className="flex items-center gap-1.5 text-[12px]"
                  >
                    {result.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-status-success" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-status-danger" />
                    )}
                    <span className="tnum shrink-0 font-medium text-foreground">
                      {result.code || '待办'}
                    </span>
                    <span
                      className={
                        result.ok ? 'text-status-success' : 'text-status-danger'
                      }
                    >
                      {result.message}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {visibleItems.length === 0 ? (
            <EmptyState
              title="该类型暂无待办"
              description="切换类型筛选查看其他待办，或前往工作看板继续处理环节。"
              action={
                <Button variant="outline" size="sm" onClick={() => setKindFilter('all')}>
                  查看全部待办
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {visibleItems.map((item: InboxItem) => (
                <InboxRow
                  key={item.id}
                  item={item}
                  selected={selectedIds.includes(item.id)}
                  onToggle={handleToggle}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default InboxPage;

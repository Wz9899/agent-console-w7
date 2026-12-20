import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FilterX, Plus } from 'lucide-react';
import {
  BOARD_COLUMNS,
  ISSUE_STATUS_LABELS,
  type ChainInfo,
  type DomainInfo,
  type IssueInfo,
  type IssueStatus,
  type SavedViewInfo,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getMe,
  listChains,
  listDomains,
  listIssues,
} from '@client/src/api/console';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { EmptyState, ErrorBlock, PageHeader } from '@client/src/components/console/shared';
import { PaginationBar } from '@client/src/components/console/PaginationBar';
import { WorkFilters } from './WorkFilters';
import { WorkBoard } from './WorkBoard';
import { WorkChainGroups } from './WorkChainGroups';
import { WorkBatchBar } from './WorkBatchBar';
import { SavedViewsBar } from './SavedViewsBar';
import { NewChainDialog } from './NewChainDialog';
import { ALL_OPTION, isIssueOverdue, type WorkView } from './work-types';

function csvEscape(value: string): string {
  const normalized = value.replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@]/.test(normalized) ? `'${normalized}` : normalized;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportIssuesCsv(issues: IssueInfo[]): void {
  const headers: string[] = [
    '工单号',
    '标题',
    '链条编号',
    '链条标题',
    '环节序号',
    '所属域',
    '状态',
    '承接方',
    '凭证已交',
    '凭证要求',
    'SLA截止',
    'SLA逾期',
    '创建时间',
  ];
  const rows: string[] = issues.map((issue: IssueInfo) =>
    [
      issue.code,
      issue.title,
      issue.chainCode,
      issue.chainTitle,
      String(issue.seq),
      issue.domainName,
      ISSUE_STATUS_LABELS[issue.status],
      issue.assigneeLabel,
      String(issue.credentials.length),
      String(issue.credentialsRequired.length),
      issue.slaDueAt ?? '',
      isIssueOverdue(issue) ? '是' : '否',
      issue.createdAt,
    ]
      .map(csvEscape)
      .join(','),
  );
  const csv = `\ufeff${[headers.map(csvEscape).join(','), ...rows].join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const link = document.createElement('a');
  link.href = url;
  link.download = `work-issues-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const PAGE_SIZE = 10;

const BoardSkeleton: React.FC = () => (
  <>
    <div className="space-y-2 md:hidden" aria-hidden>
      {[0, 1, 2, 3].map((card: number) => (
        <div key={card} className="rounded-md border border-border bg-card p-2.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-2 h-4 w-full" />
          <Skeleton className="mt-1.5 h-4 w-2/3" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
    <div className="kanban-scroll hidden gap-3 overflow-x-auto pb-2 md:flex" aria-hidden>
    {BOARD_COLUMNS.map((status: IssueStatus) => (
      <div
        key={status}
        className="w-[268px] shrink-0 rounded-md border border-border bg-card/60"
      >
        <div className="border-b border-border px-3 py-2">
          <Skeleton className="h-5 w-20" />
        </div>
        <div className="space-y-2 p-2">
          {[0, 1].map((card: number) => (
            <div key={card} className="rounded-md border border-border bg-card p-2.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-2 h-4 w-full" />
              <Skeleton className="mt-1.5 h-4 w-2/3" />
              <Skeleton className="mt-2 h-3 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    ))}
    </div>
  </>
);

const WorkPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<WorkView>('board');
  const [statusFilter, setStatusFilter] = useState<string>(ALL_OPTION);
  const [onlyMine, setOnlyMine] = useState<boolean>(false);
  const [keyword, setKeyword] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newOpen, setNewOpen] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const { effectiveRole } = useRolePreview();

  const domainFilter = searchParams.get('domain') ?? ALL_OPTION;
  const newFromQuery = searchParams.get('new') === '1';
  const viewFromQuery = searchParams.get('view');

  useEffect(() => {
    if (
      viewFromQuery === 'board' ||
      viewFromQuery === 'list' ||
      viewFromQuery === 'mine' ||
      viewFromQuery === 'chain'
    ) {
      setView(viewFromQuery);
    } else {
      setView('board');
    }
  }, [viewFromQuery]);

  const setDomainFilter = (value: string): void => {
    const next = new URLSearchParams(searchParams);
    if (value === ALL_OPTION) next.delete('domain');
    else next.set('domain', value);
    setSearchParams(next, { replace: true });
  };

  const dialogOpen = newOpen || newFromQuery;
  const handleDialogOpenChange = (open: boolean): void => {
    setNewOpen(open);
    if (!open && newFromQuery) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  };

  const issuesQuery = useQuery({ queryKey: ['issues'], queryFn: listIssues });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });
  const chainsQuery = useQuery({
    queryKey: ['chains'],
    queryFn: listChains,
    enabled: effectiveRole === 'requester',
  });
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const meId = meQuery.data?.member.id;
  const requesterChainIds = useMemo<Set<string>>(() => {
    const ids = new Set<string>();
    (chainsQuery.data ?? []).forEach((chain: ChainInfo) => {
      if (chain.requesterId === meId) ids.add(chain.id);
    });
    return ids;
  }, [chainsQuery.data, meId]);
  const canCreateChain: boolean = effectiveRole === 'requester' || effectiveRole === 'admin';
  const canBatch: boolean = effectiveRole === 'admin';

  const allIssues: IssueInfo[] = useMemo<IssueInfo[]>(
    () => issuesQuery.data?.items ?? [],
    [issuesQuery.data],
  );
  const domains: DomainInfo[] = domainsQuery.data ?? [];

  const filteredIssues = useMemo<IssueInfo[]>(() => {
    const kw = keyword.trim().toLowerCase();
    const needMine = onlyMine || view === 'mine';
    return allIssues.filter((issue: IssueInfo) => {
      if (domainFilter !== ALL_OPTION && issue.domainKey !== domainFilter) return false;
      if (statusFilter !== ALL_OPTION && issue.status !== statusFilter) return false;
      if (needMine) {
        if (effectiveRole === 'requester') {
          if (!requesterChainIds.has(issue.chainId)) return false;
        } else if (issue.assigneeMemberId !== meId) {
          return false;
        }
      }
      if (kw) {
        const haystack = `${issue.title} ${issue.code} ${issue.chainCode} ${issue.chainTitle}`.toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [
    allIssues,
    domainFilter,
    statusFilter,
    onlyMine,
    view,
    meId,
    keyword,
    effectiveRole,
    requesterChainIds,
  ]);

  useEffect(() => {
    setPage(1);
  }, [domainFilter, statusFilter, onlyMine, keyword, view, effectiveRole]);

  const paginatedIssues = useMemo<IssueInfo[]>(() => {
    const start = (Math.max(page, 1) - 1) * PAGE_SIZE;
    return filteredIssues.slice(start, start + PAGE_SIZE);
  }, [filteredIssues, page]);

  const grouped = useMemo<Map<IssueStatus, IssueInfo[]>>(() => {
    const map = new Map<IssueStatus, IssueInfo[]>();
    BOARD_COLUMNS.forEach((status: IssueStatus) => map.set(status, []));
    paginatedIssues.forEach((issue: IssueInfo) => {
      const list = map.get(issue.status);
      if (list) list.push(issue);
    });
    return map;
  }, [paginatedIssues]);

  const handleToggleSelect = (id: string, checked: boolean): void => {
    setSelectedIds((prev: string[]) => {
      if (checked) return prev.includes(id) ? prev : [...prev, id];
      return prev.filter((item: string) => item !== id);
    });
  };

  const handleApplyView = (saved: SavedViewInfo): void => {
    const nextView: WorkView =
      saved.view === 'list'
        ? 'list'
        : saved.view === 'mine'
          ? 'mine'
          : saved.view === 'chain'
            ? 'chain'
            : 'board';
    setView(nextView);
    setStatusFilter(saved.status || ALL_OPTION);
    setOnlyMine(saved.assigneeType === 'mine');
    setDomainFilter(saved.domainKey || ALL_OPTION);
  };

  const handleExport = (): void => {
    exportIssuesCsv(filteredIssues);
    toast.success(`已导出 ${filteredIssues.length} 条环节`);
  };

  const clearFilters = (): void => {
    setStatusFilter(ALL_OPTION);
    setOnlyMine(false);
    setKeyword('');
    const next = new URLSearchParams(searchParams);
    next.delete('domain');
    setSearchParams(next, { replace: true });
  };

  const isLoading =
    issuesQuery.isLoading ||
    (view === 'mine' && meQuery.isLoading) ||
    (effectiveRole === 'requester' && chainsQuery.isLoading);

  return (
    <div className="space-y-4">
      <PageHeader
        title="工作看板"
        subtitle="按域与状态查看环节工单，支持看板、列表、我的、按链分组四种视图与批量处理。"
        actions={
          canCreateChain ? (
            <Button className="gap-1.5" onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" />
              新建诉求
            </Button>
          ) : null
        }
      />

      <div className="space-y-3">
        <WorkFilters
          domains={domains}
          domainFilter={domainFilter}
          onDomainChange={setDomainFilter}
          statusFilter={statusFilter}
          onStatusChange={setStatusFilter}
          onlyMine={onlyMine}
          onOnlyMineChange={setOnlyMine}
          keyword={keyword}
          onKeywordChange={setKeyword}
          view={view}
          onViewChange={setView}
          onExport={handleExport}
          exportDisabled={filteredIssues.length === 0}
        />
        <SavedViewsBar
          view={view}
          status={statusFilter}
          domainKey={domainFilter}
          onlyMine={onlyMine}
          onApply={handleApplyView}
        />
        {selectedIds.length > 0 && canBatch ? (
          <WorkBatchBar issueIds={selectedIds} onClear={() => setSelectedIds([])} />
        ) : null}
      </div>

      {isLoading ? (
        <BoardSkeleton />
      ) : issuesQuery.isError ||
        (view === 'mine' && meQuery.isError) ||
        (effectiveRole === 'requester' && chainsQuery.isError) ? (
        <ErrorBlock
          message={getErrorMessage(
            issuesQuery.error ?? meQuery.error ?? chainsQuery.error,
            '环节列表加载失败',
          )}
          onRetry={() => {
            void issuesQuery.refetch();
            if (view === 'mine') void meQuery.refetch();
            if (effectiveRole === 'requester') void chainsQuery.refetch();
          }}
        />
      ) : allIssues.length === 0 ? (
        <EmptyState
          title="还没有环节工单"
          description="用一句话描述诉求，拆解成有依赖的环节后开始派工。"
          action={
            canCreateChain ? (
              <Button size="sm" className="gap-1.5" onClick={() => setNewOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                新建诉求
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link to="/inbox">前往收件箱</Link>
              </Button>
            )
          }
        />
      ) : filteredIssues.length === 0 ? (
        <EmptyState
          title="没有符合条件的环节"
          description="当前筛选条件下没有匹配的工单，清空筛选后再看。"
          action={
            <Button variant="outline" size="sm" className="gap-1.5" onClick={clearFilters}>
              <FilterX className="h-3.5 w-3.5" />
              清空筛选
            </Button>
          }
        />
      ) : view === 'chain' ? (
        <WorkChainGroups
          issues={paginatedIssues}
          domains={domains}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
        />
      ) : (
        <WorkBoard
          view={view}
          issues={paginatedIssues}
          grouped={grouped}
          domains={domains}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
        />
      )}

      {filteredIssues.length > 0 ? (
        <PaginationBar
          page={page}
          pageSize={PAGE_SIZE}
          total={filteredIssues.length}
          onPageChange={setPage}
          itemLabel="条环节"
        />
      ) : null}

      <NewChainDialog
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        defaultExplainOpen={searchParams.get('explain') === '1'}
      />
    </div>
  );
};

export default WorkPage;

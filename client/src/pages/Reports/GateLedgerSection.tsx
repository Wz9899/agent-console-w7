import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Filter,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  GateLedgerResponse,
  GateLedgerRow,
  GateLedgerStatus,
} from '@shared/api.interface';
import { getErrorMessage, getGateLedger } from '@client/src/api/console';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Calendar } from '@client/src/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@client/src/components/ui/popover';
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
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';

type LedgerStatusFilter = 'all' | GateLedgerStatus;
type LedgerSort =
  | 'returned_desc'
  | 'returned_asc'
  | 'duration_desc'
  | 'duration_asc';

const STATUS_FILTER_LABELS: Record<LedgerStatusFilter, string> = {
  all: '全部状态',
  settled: '已补齐',
  open: '未补齐',
};

const SORT_LABELS: Record<LedgerSort, string> = {
  returned_desc: '退回时间倒序',
  returned_asc: '退回时间正序',
  duration_desc: '补齐耗时从长到短',
  duration_asc: '补齐耗时从短到长',
};

function toShanghaiDateKey(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function toPickerDateKey(date: Date | undefined): string {
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateLabel(date: Date | undefined): string {
  return toPickerDateKey(date) || '待选';
}

const LedgerSkeleton: React.FC = () => (
  <div className="space-y-3" aria-hidden>
    <div className="grid gap-3 sm:grid-cols-3">
      {[0, 1, 2].map((item: number) => (
        <Skeleton key={item} className="h-20 w-full" />
      ))}
    </div>
    <Skeleton className="h-9 w-full" />
    {[0, 1, 2, 3].map((item: number) => (
      <Skeleton key={item} className="h-12 w-full" />
    ))}
  </div>
);

const DateFilterButton: React.FC<{
  label: string;
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
}> = ({ label, value, onChange }) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          'h-8 justify-start gap-1.5 text-[12px] font-normal',
          value ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <CalendarDays className="h-3.5 w-3.5" />
        {label}：{formatDateLabel(value)}
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-auto p-2">
      <Calendar
        mode="single"
        selected={value}
        onSelect={(date: Date | undefined) => onChange(date)}
      />
      {value ? (
        <div className="flex justify-end border-t border-border pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-[11px]"
            onClick={() => onChange(undefined)}
          >
            清除日期
          </Button>
        </div>
      ) : null}
    </PopoverContent>
  </Popover>
);

const StatusBadgeCell: React.FC<{ status: GateLedgerStatus }> = ({ status }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
      status === 'settled'
        ? 'border-status-success/50 bg-status-success/10 text-status-success'
        : 'border-status-danger/50 bg-status-danger/10 text-status-danger',
    )}
  >
    {status === 'settled' ? (
      <CheckCircle2 className="h-3 w-3" />
    ) : (
      <XCircle className="h-3 w-3" />
    )}
    {status === 'settled' ? '已补齐' : '未补齐'}
  </span>
);

const MissingItemsCell: React.FC<{ row: GateLedgerRow }> = ({ row }) => (
  <div className="flex flex-wrap items-center gap-1">
    {row.missingItems.length > 0 ? (
      row.missingItems.map((item: string) => (
        <span
          key={item}
          className="rounded-[3px] border border-status-danger/40 bg-status-danger/5 px-1.5 py-0.5 text-[11px] font-medium text-status-danger"
        >
          {item}
        </span>
      ))
    ) : (
      <span className="text-[11px] text-muted-foreground">待补</span>
    )}
    {row.source === 'history_sample' ? (
      <Badge variant="outline" className="rounded-full text-[10px] font-normal">
        历史样本
      </Badge>
    ) : null}
  </div>
);

const GateLedgerSection: React.FC = () => {
  const [searchParams] = useSearchParams();
  const ledgerChainParam = searchParams.get('ledgerChain') ?? 'all';
  const ledgerQuery = useQuery({ queryKey: ['gate-ledger'], queryFn: getGateLedger });
  const [chainFilter, setChainFilter] = useState<string>(ledgerChainParam);
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<LedgerStatusFilter>('all');
  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [sortBy, setSortBy] = useState<LedgerSort>('returned_desc');

  useEffect(() => {
    if (ledgerChainParam !== 'all') {
      setChainFilter(ledgerChainParam);
      const timer = window.setTimeout(() => {
        document.getElementById('gate-ledger')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 180);
      return () => window.clearTimeout(timer);
    }
    setChainFilter('all');
    return undefined;
  }, [ledgerChainParam]);

  const data: GateLedgerResponse | undefined = ledgerQuery.data;
  const rows = data?.rows ?? [];

  const chainOptions = useMemo(
    () => Array.from(new Set(rows.map((row: GateLedgerRow) => row.chainCode))).sort(),
    [rows],
  );
  const domainOptions = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((row: GateLedgerRow) => map.set(row.domainKey, row.domainName));
    return Array.from(map.entries());
  }, [rows]);
  const assigneeOptions = useMemo(
    () => Array.from(new Set(rows.map((row: GateLedgerRow) => row.assigneeLabel))).sort(),
    [rows],
  );

  const filteredRows = useMemo<GateLedgerRow[]>(() => {
    const fromKey = toPickerDateKey(fromDate);
    const toKey = toPickerDateKey(toDate);
    const list = rows.filter((row: GateLedgerRow) => {
      if (chainFilter !== 'all' && row.chainCode !== chainFilter) return false;
      if (domainFilter !== 'all' && row.domainKey !== domainFilter) return false;
      if (assigneeFilter !== 'all' && row.assigneeLabel !== assigneeFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (fromKey || toKey) {
        const dateKey = toShanghaiDateKey(row.returnedAt);
        if (!dateKey) return false;
        if (fromKey && dateKey < fromKey) return false;
        if (toKey && dateKey > toKey) return false;
      }
      return true;
    });
    return [...list].sort((a: GateLedgerRow, b: GateLedgerRow) => {
      if (sortBy === 'returned_desc' || sortBy === 'returned_asc') {
        const aTime = a.returnedAt ? new Date(a.returnedAt).getTime() : -1;
        const bTime = b.returnedAt ? new Date(b.returnedAt).getTime() : -1;
        return sortBy === 'returned_desc' ? bTime - aTime : aTime - bTime;
      }
      const aDuration = a.durationMinutes;
      const bDuration = b.durationMinutes;
      if (aDuration === null && bDuration === null) return 0;
      if (aDuration === null) return 1;
      if (bDuration === null) return -1;
      return sortBy === 'duration_desc' ? bDuration - aDuration : aDuration - bDuration;
    });
  }, [
    rows,
    chainFilter,
    domainFilter,
    assigneeFilter,
    statusFilter,
    fromDate,
    toDate,
    sortBy,
  ]);

  const summary = useMemo(() => {
    const settled = filteredRows.filter((row: GateLedgerRow) => row.status === 'settled').length;
    const complete = filteredRows.filter(
      (row: GateLedgerRow) =>
        row.returnedAt !== null &&
        row.settledAt !== null &&
        row.durationMinutes !== null,
    );
    const sum = complete.reduce(
      (total: number, row: GateLedgerRow) => total + (row.durationMinutes ?? 0),
      0,
    );
    const avg =
      complete.length > 0 ? Math.round((sum / complete.length) * 10) / 10 : null;
    return {
      total: filteredRows.length,
      settled,
      open: filteredRows.length - settled,
      avg,
      sampleCount: complete.length,
    };
  }, [filteredRows]);

  const hasActiveFilter =
    chainFilter !== 'all' ||
    domainFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    statusFilter !== 'all' ||
    !!fromDate ||
    !!toDate ||
    sortBy !== 'returned_desc';

  const resetFilters = (): void => {
    setChainFilter('all');
    setDomainFilter('all');
    setAssigneeFilter('all');
    setStatusFilter('all');
    setFromDate(undefined);
    setToDate(undefined);
    setSortBy('returned_desc');
  };

  return (
    <section id="gate-ledger" aria-label="门禁拦截台账" className="scroll-mt-4">
      <CardShell className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold text-foreground">
              <ShieldAlert className="h-4 w-4" />
              门禁拦截台账
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              把每一次凭证门禁退回变成可筛的一行记录，回答谁老是被退、退回后多久补齐、缺的到底是什么。
            </p>
          </div>
          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            报表第 9 项
          </span>
        </div>

        {ledgerQuery.isLoading ? (
          <LedgerSkeleton />
        ) : ledgerQuery.isError ? (
          <ErrorBlock
            message={getErrorMessage(ledgerQuery.error, '加载门禁拦截台账失败')}
            onRetry={() => {
              void ledgerQuery.refetch();
            }}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-border bg-background/60 p-3">
                <p className="text-[11px] text-muted-foreground">记录条数</p>
                <p className="tnum mt-1 text-[24px] font-semibold leading-tight text-foreground">
                  {summary.total}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background/60 p-3">
                <p className="text-[11px] text-muted-foreground">已补齐 / 未补齐</p>
                <p className="tnum mt-1 text-[24px] font-semibold leading-tight text-foreground">
                  <span className="text-status-success">{summary.settled}</span>
                  <span className="mx-1 text-muted-foreground">/</span>
                  <span className={summary.open > 0 ? 'text-status-danger' : 'text-muted-foreground'}>
                    {summary.open}
                  </span>
                </p>
              </div>
              <div className="rounded-md border border-border bg-background/60 p-3">
                <p className="text-[11px] text-muted-foreground">平均补齐耗时</p>
                <p className="tnum mt-1 text-[24px] font-semibold leading-tight text-foreground">
                  {summary.avg === null ? '—' : `${summary.avg} 分钟`}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  仅统计退回与补齐时间完整的 {summary.sampleCount} 条记录（退回时间待补的历史样本不计入）
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-background/50 p-2.5">
              <span className="inline-flex h-8 items-center gap-1 text-[12px] text-muted-foreground">
                <Filter className="h-3.5 w-3.5" />
                筛选
              </span>
              <Select value={chainFilter} onValueChange={setChainFilter}>
                <SelectTrigger size="sm" aria-label="按链筛选" className="h-8 w-36 text-[12px]">
                  <SelectValue placeholder="全部链" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部链</SelectItem>
                  {chainOptions.map((code: string) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={domainFilter} onValueChange={setDomainFilter}>
                <SelectTrigger size="sm" aria-label="按域筛选" className="h-8 w-40 text-[12px]">
                  <SelectValue placeholder="全部域" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部域</SelectItem>
                  {domainOptions.map(([key, name]) => (
                    <SelectItem key={key} value={key}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
                <SelectTrigger size="sm" aria-label="按承接方筛选" className="h-8 w-44 text-[12px]">
                  <SelectValue placeholder="全部承接方" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部承接方</SelectItem>
                  {assigneeOptions.map((name: string) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(value: string) => setStatusFilter(value as LedgerStatusFilter)}
              >
                <SelectTrigger size="sm" aria-label="按是否已补齐筛选" className="h-8 w-28 text-[12px]">
                  <SelectValue placeholder="全部状态" />
                </SelectTrigger>
                <SelectContent>
                  {(['all', 'settled', 'open'] as LedgerStatusFilter[]).map((value) => (
                    <SelectItem key={value} value={value}>
                      {STATUS_FILTER_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <DateFilterButton label="开始日期" value={fromDate} onChange={setFromDate} />
              <DateFilterButton label="结束日期" value={toDate} onChange={setToDate} />
              <Select
                value={sortBy}
                onValueChange={(value: string) => setSortBy(value as LedgerSort)}
              >
                <SelectTrigger size="sm" aria-label="排序方式" className="h-8 w-40 text-[12px]">
                  <SelectValue placeholder="排序方式" />
                </SelectTrigger>
                <SelectContent>
                  {(
                    [
                      'returned_desc',
                      'returned_asc',
                      'duration_desc',
                      'duration_asc',
                    ] as LedgerSort[]
                  ).map((value) => (
                    <SelectItem key={value} value={value}>
                      {SORT_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasActiveFilter ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 text-[12px]"
                  onClick={resetFilters}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  重置
                </Button>
              ) : null}
            </div>

            {filteredRows.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="h-5 w-5" />}
                title="暂无符合条件的门禁拦截记录"
                description="调整筛选条件，或切换到全部链 / 全部状态查看。"
                action={
                  <Button type="button" size="sm" variant="outline" onClick={resetFilters}>
                    重置筛选
                  </Button>
                }
              />
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                  {filteredRows.map((row: GateLedgerRow) => (
                    <article
                      key={row.id}
                      className="space-y-2 rounded-md border border-border bg-card p-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.chainId ? (
                          <Link to={`/chains/${row.chainId}`} className="inline-flex">
                            <CodePlate code={row.chainCode} />
                          </Link>
                        ) : (
                          <CodePlate code={row.chainCode} />
                        )}
                        {row.issueId ? (
                          <Link
                            to={`/issues/${row.issueId}`}
                            className="tnum text-[12px] font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {row.issueCode}
                          </Link>
                        ) : (
                          <span className="tnum text-[12px]">{row.issueCode}</span>
                        )}
                        <span className="ml-auto">
                          <StatusBadgeCell status={row.status} />
                        </span>
                      </div>
                      <p className="break-words text-[13px] font-medium text-foreground">
                        {row.issueTitle}
                      </p>
                      <MissingItemsCell row={row} />
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span>承接方：{row.assigneeLabel || '待补'}</span>
                        <span>经手人：{row.handlerName || '待补'}</span>
                        <span>
                          退回：<span className="tnum">{row.returnedAt ? fmtDateTime(row.returnedAt) : '待补'}</span>
                        </span>
                        <span>
                          补齐：<span className="tnum">{row.settledAt ? fmtDateTime(row.settledAt) : '待补'}</span>
                        </span>
                        <span>
                          耗时：
                          <span className="tnum">
                            {row.durationMinutes !== null ? `${row.durationMinutes} 分钟` : '待补'}
                          </span>
                        </span>
                        <span>域：{row.domainName}</span>
                      </div>
                      <p className="break-words text-[11px] text-muted-foreground">
                        退回原因原文：{row.reasonRaw || '待补'}
                      </p>
                    </article>
                  ))}
                </div>

                <div className="kanban-scroll hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[1100px] border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-border text-[11px] text-muted-foreground">
                        <th className="py-2 pr-2 font-medium">链号</th>
                        <th className="py-2 pr-2 font-medium">环节</th>
                        <th className="py-2 pr-2 font-medium">承接方</th>
                        <th className="py-2 pr-2 font-medium">缺失项</th>
                        <th className="py-2 pr-2 font-medium">退回时间</th>
                        <th className="py-2 pr-2 font-medium">补齐时间</th>
                        <th className="py-2 pr-2 font-medium">补齐耗时（分钟）</th>
                        <th className="py-2 pr-2 font-medium">经手人</th>
                        <th className="py-2 pr-2 font-medium">退回原因原文</th>
                        <th className="py-2 font-medium">状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row: GateLedgerRow) => (
                        <tr
                          key={row.id}
                          className="border-b border-border/70 align-top transition-colors last:border-b-0 hover:bg-accent/30"
                        >
                          <td className="py-2.5 pr-2 align-top">
                            {row.chainId ? (
                              <Link to={`/chains/${row.chainId}`} className="inline-flex">
                                <CodePlate code={row.chainCode} />
                              </Link>
                            ) : (
                              <CodePlate code={row.chainCode} />
                            )}
                            <p className="mt-1 text-[11px] text-muted-foreground">{row.domainName}</p>
                          </td>
                          <td className="max-w-[150px] py-2.5 pr-2 align-top">
                            {row.issueId ? (
                              <Link
                                to={`/issues/${row.issueId}`}
                                className="tnum text-[11px] font-medium text-primary hover:underline"
                              >
                                {row.issueCode}
                              </Link>
                            ) : (
                              <span className="tnum text-[11px] text-muted-foreground">
                                {row.issueCode}
                              </span>
                            )}
                            <p className="mt-0.5 break-words text-[12px] text-foreground" title={row.issueTitle}>
                              {row.issueTitle}
                            </p>
                          </td>
                          <td className="max-w-[95px] py-2.5 pr-2 align-top break-words text-foreground">
                            {row.assigneeLabel || '待补'}
                          </td>
                          <td className="max-w-[150px] py-2.5 pr-2 align-top">
                            <MissingItemsCell row={row} />
                          </td>
                          <td className="tnum whitespace-nowrap py-2.5 pr-2 align-top text-[11px] text-muted-foreground">
                            {row.returnedAt ? fmtDateTime(row.returnedAt) : '待补'}
                          </td>
                          <td className="tnum whitespace-nowrap py-2.5 pr-2 align-top text-[11px] text-muted-foreground">
                            {row.settledAt ? fmtDateTime(row.settledAt) : '待补'}
                          </td>
                          <td className="tnum whitespace-nowrap py-2.5 pr-2 align-top text-[11px] font-medium text-foreground">
                            {row.durationMinutes !== null ? `${row.durationMinutes} 分钟` : '待补'}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-2 align-top text-foreground">
                            {row.handlerName || '待补'}
                          </td>
                          <td className="max-w-[210px] py-2.5 pr-2 align-top break-words text-[11px] leading-relaxed text-muted-foreground">
                            {row.reasonRaw || '待补'}
                          </td>
                          <td className="py-2.5 align-top">
                            <StatusBadgeCell status={row.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-[11px] text-muted-foreground">
                  默认按退回时间倒序；退回时间未记到分钟的历史样本统一显示「待补」，不计入平均补齐耗时。
                </p>
              </>
            )}
          </>
        )}
      </CardShell>
    </section>
  );
};

export default GateLedgerSection;

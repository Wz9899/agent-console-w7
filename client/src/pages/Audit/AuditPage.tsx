import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { zhCN } from 'react-day-picker/locale';
import { CalendarDays, History, Search, X } from 'lucide-react';
import type { ActivityInfo } from '@shared/api.interface';
import { getErrorMessage, listAudit } from '@client/src/api/console';
import {
  EmptyState,
  ErrorBlock,
  PageHeader,
} from '@client/src/components/console/shared';
import { Button } from '@client/src/components/ui/button';
import { Calendar } from '@client/src/components/ui/calendar';
import { Card } from '@client/src/components/ui/card';
import { PaginationBar } from '@client/src/components/console/PaginationBar';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@client/src/components/ui/popover';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { AuditRecordRow } from './AuditRecordRow';

interface AuditQueryParams {
  issueCode?: string;
  chainCode?: string;
  from?: string;
  to?: string;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const formatDate = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const startOfDayIso = (date: Date): string =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).toISOString();

const endOfDayIso = (date: Date): string =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).toISOString();

const DateField: React.FC<{
  id: string;
  label: string;
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
}> = ({ id, label, value, onChange }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 flex-1 basis-40 space-y-1">
      <Label htmlFor={id} className="text-[12px] text-muted-foreground">
        {label}
      </Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            aria-label={label}
            className="h-9 w-full justify-start gap-2 px-2.5 text-[13px] font-normal"
          >
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className={cn('tnum', !value && 'text-muted-foreground')}>
              {value ? formatDate(value) : '选择日期'}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            locale={zhCN}
            selected={value}
            defaultMonth={value ?? new Date()}
            onSelect={(date: Date | undefined) => {
              onChange(date);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
};

const AuditSkeleton: React.FC = () => (
  <div className="space-y-2">
    {Array.from({ length: 5 }).map((_: unknown, i: number) => (
      <div
        key={i}
        className="flex flex-col gap-2 rounded-md border border-border bg-card px-3 py-2.5 shadow-xs sm:flex-row sm:gap-3"
      >
        <div className="space-y-1 sm:w-28">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-16" />
        </div>
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-4 w-52" />
          <Skeleton className="h-3 w-full max-w-lg" />
        </div>
        <Skeleton className="h-7 w-32" />
      </div>
    ))}
  </div>
);

const AUDIT_PAGE_SIZE = 10;

const AuditPage: React.FC = () => {
  const [page, setPage] = useState(1);
  const [issueCode, setIssueCode] = useState('');
  const [chainCode, setChainCode] = useState('');
  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [applied, setApplied] = useState<AuditQueryParams>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const auditQuery = useQuery({
    queryKey: [
      'audit',
      applied.issueCode ?? '',
      applied.chainCode ?? '',
      applied.from ?? '',
      applied.to ?? '',
    ],
    queryFn: () => listAudit(applied),
  });

  const records: ActivityInfo[] = auditQuery.data ?? [];
  const paginatedRecords: ActivityInfo[] = useMemo(() => {
    const start = (Math.max(page, 1) - 1) * AUDIT_PAGE_SIZE;
    return records.slice(start, start + AUDIT_PAGE_SIZE);
  }, [records, page]);
  const hasFilter: boolean = Boolean(
    applied.issueCode || applied.chainCode || applied.from || applied.to,
  );
  const loading: boolean = auditQuery.isLoading;

  const handleApply = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setExpandedId(null);
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      toast.error('开始日期不能晚于结束日期');
      return;
    }
    const next: AuditQueryParams = {};
    const issue: string = issueCode.trim();
    const chain: string = chainCode.trim();
    if (issue) next.issueCode = issue;
    if (chain) next.chainCode = chain;
    if (fromDate) next.from = startOfDayIso(fromDate);
    if (toDate) next.to = endOfDayIso(toDate);
    setApplied(next);
    setPage(1);
  };

  const handleReset = (): void => {
    setIssueCode('');
    setChainCode('');
    setFromDate(undefined);
    setToDate(undefined);
    setApplied({});
    setExpandedId(null);
    setPage(1);
  };

  const handleToggle = (id: string): void => {
    setExpandedId((prev: string | null) => (prev === id ? null : id));
  };

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="回放与审计"
        subtitle="按环节编号、链编号与时间范围回放每一次状态变化和操作记录"
      />

      <Card className="rounded-md border-border bg-card p-3 shadow-xs">
        <form onSubmit={handleApply} className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-48 space-y-1">
            <Label htmlFor="audit-issue-code" className="text-[12px] text-muted-foreground">
              环节编号
            </Label>
            <Input
              id="audit-issue-code"
              value={issueCode}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setIssueCode(e.target.value)}
              placeholder="如 CH-0001-L2"
              aria-label="环节编号"
              className="tnum h-9 text-[13px]"
            />
          </div>
          <div className="min-w-0 flex-1 basis-48 space-y-1">
            <Label htmlFor="audit-chain-code" className="text-[12px] text-muted-foreground">
              链编号
            </Label>
            <Input
              id="audit-chain-code"
              value={chainCode}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setChainCode(e.target.value)}
              placeholder="如 CH-0001"
              aria-label="链编号"
              className="tnum h-9 text-[13px]"
            />
          </div>
          <DateField
            id="audit-from"
            label="开始日期"
            value={fromDate}
            onChange={(date: Date | undefined) => setFromDate(date)}
          />
          <DateField
            id="audit-to"
            label="结束日期"
            value={toDate}
            onChange={(date: Date | undefined) => setToDate(date)}
          />
          <div className="flex shrink-0 items-center gap-2">
            <Button type="submit" size="sm" className="h-9 gap-1.5">
              <Search className="h-4 w-4" />
              查询
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              onClick={handleReset}
            >
              <X className="h-4 w-4" />
              清空
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        {loading ? (
          <Skeleton className="h-3 w-24" />
        ) : (
          <p className="text-[12px] text-muted-foreground">共 {records.length} 条记录</p>
        )}
        {hasFilter ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-[12px]"
            onClick={handleReset}
          >
            <X className="h-3.5 w-3.5" />
            清空筛选条件
          </Button>
        ) : null}
      </div>

      {auditQuery.isLoading ? (
        <AuditSkeleton />
      ) : auditQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(auditQuery.error, '加载回放记录失败')}
          onRetry={() => void auditQuery.refetch()}
        />
      ) : records.length === 0 ? (
        <EmptyState
          title="没有符合条件的回放记录"
          description={
            hasFilter
              ? '可调整环节编号、链编号或时间范围后重新查询。'
              : '任务链产生状态变化后，每一次操作都会在这里留下记录。'
          }
          icon={<History className="h-5 w-5" />}
          action={
            hasFilter ? (
              <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                清空筛选条件
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link to="/work">前往工作看板</Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="space-y-2">
            {paginatedRecords.map((record: ActivityInfo) => (
              <AuditRecordRow
                key={record.id}
                record={record}
                expanded={expandedId === record.id}
                onToggle={handleToggle}
              />
            ))}
          </div>
          <PaginationBar
            page={page}
            pageSize={AUDIT_PAGE_SIZE}
            total={records.length}
            onPageChange={setPage}
            itemLabel="条记录"
          />
        </>
      )}
    </div>
  );
};

export default AuditPage;

import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import {
  BOARD_COLUMNS,
  ISSUE_STATUS_LABELS,
  type DomainInfo,
  type IssueInfo,
  type IssueStatus,
} from '@shared/api.interface';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  CodePlate,
  DomainChip,
  GateBar,
  StatusBadge,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import { IssueCard } from './IssueCard';
import { isIssueOverdue, type WorkView } from './work-types';

interface WorkBoardProps {
  view: WorkView;
  issues: IssueInfo[];
  grouped: Map<IssueStatus, IssueInfo[]>;
  domains: DomainInfo[];
  selectedIds: string[];
  onToggleSelect: (id: string, checked: boolean) => void;
}

export const WorkBoard: React.FC<WorkBoardProps> = ({
  view,
  issues,
  grouped,
  domains,
  selectedIds,
  onToggleSelect,
}) => {
  const selectedSet = useMemo<Set<string>>(() => new Set(selectedIds), [selectedIds]);
  const highRiskByKey = useMemo<Map<string, boolean>>(() => {
    const map = new Map<string, boolean>();
    domains.forEach((domain: DomainInfo) => map.set(domain.key, domain.highRisk));
    return map;
  }, [domains]);

  if (view === 'list' || view === 'mine') {
    return (
      <>
        <div className="space-y-2 md:hidden">
          {issues.map((issue: IssueInfo) => (
            <IssueCard
              key={issue.id}
              issue={issue}
              checked={selectedSet.has(issue.id)}
              highRisk={highRiskByKey.get(issue.domainKey)}
              onCheckedChange={(checked: boolean) => onToggleSelect(issue.id, checked)}
            />
          ))}
        </div>

        <div className="kanban-scroll hidden overflow-x-auto rounded-md border border-border bg-card shadow-xs md:block">
          <table className="w-full min-w-[880px] border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-[11px] text-muted-foreground">
                <th scope="col" className="w-9 px-2 py-2">
                  <span className="sr-only">选择</span>
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  工单号
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  标题
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  域
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  状态
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  承接方
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  凭证
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  SLA
                </th>
              </tr>
            </thead>
            <tbody>
              {issues.map((issue: IssueInfo) => {
                const selected = selectedSet.has(issue.id);
                const overdue = isIssueOverdue(issue);
                return (
                  <tr
                    key={issue.id}
                    className={cn(
                      'border-b border-border/70 transition-colors last:border-b-0 hover:bg-accent',
                      selected && 'bg-primary/5 hover:bg-primary/10',
                    )}
                  >
                    <td
                      className={cn(
                        'w-9 px-2 py-2 align-middle',
                        selected && 'border-l-[3px] border-l-primary',
                      )}
                    >
                      <Checkbox
                        checked={selected}
                        onCheckedChange={(value) => onToggleSelect(issue.id, value === true)}
                        aria-label={`选择 ${issue.code} ${issue.title}`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 align-middle">
                      <Link
                        to={`/issues/${issue.id}`}
                        className="inline-flex rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      >
                        <CodePlate code={issue.code} />
                      </Link>
                    </td>
                    <td className="max-w-[320px] px-2 py-2 align-middle">
                      <Link
                        to={`/issues/${issue.id}`}
                        className="line-clamp-2 break-words font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {issue.title}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="tnum">{issue.chainCode}</span>
                        <span className="tnum">L{issue.seq}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 align-middle">
                      <DomainChip
                        name={issue.domainName}
                        highRisk={highRiskByKey.get(issue.domainKey)}
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 align-middle">
                      <StatusBadge status={issue.status} />
                    </td>
                    <td className="max-w-[150px] px-2 py-2 align-middle">
                      <span className="block truncate text-foreground" title={issue.assigneeLabel}>
                        {issue.assigneeLabel}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 align-middle">
                      <GateBar required={issue.credentialsRequired} values={issue.credentials} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 align-middle">
                      {overdue ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-danger">
                          <Clock className="h-3 w-3" />
                          SLA 逾期
                        </span>
                      ) : (
                        <span className="tnum text-[11px] text-muted-foreground">
                          {fmtDateTime(issue.slaDueAt)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {BOARD_COLUMNS.filter(
          (status: IssueStatus) => (grouped.get(status)?.length ?? 0) > 0,
        ).map((status: IssueStatus) => {
          const columnIssues = grouped.get(status) ?? [];
          return (
            <section
              key={status}
              aria-label={`${ISSUE_STATUS_LABELS[status]}列`}
              className="rounded-md border border-border bg-card/60"
            >
              <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <StatusBadge status={status} />
                <span className="tnum text-[11px] text-muted-foreground">
                  {columnIssues.length}
                </span>
              </header>
              <div className="flex flex-col gap-2 p-2">
                {columnIssues.map((issue: IssueInfo) => (
                  <IssueCard
                    key={issue.id}
                    issue={issue}
                    checked={selectedSet.has(issue.id)}
                    highRisk={highRiskByKey.get(issue.domainKey)}
                    onCheckedChange={(checked: boolean) => onToggleSelect(issue.id, checked)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <div className="kanban-scroll hidden gap-3 overflow-x-auto pb-2 md:flex">
        {BOARD_COLUMNS.map((status: IssueStatus) => {
          const columnIssues = grouped.get(status) ?? [];
          return (
            <section
              key={status}
              aria-label={`${ISSUE_STATUS_LABELS[status]}列`}
              className="flex w-[268px] shrink-0 flex-col rounded-md border border-border bg-card/60"
            >
              <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <StatusBadge status={status} />
                <span className="tnum text-[11px] text-muted-foreground">
                  {columnIssues.length}
                </span>
              </header>
              <div className="flex min-h-[84px] flex-col gap-2 p-2">
                {columnIssues.length === 0 ? (
                  <p className="px-1 py-3 text-center text-[11px] text-muted-foreground">
                    暂无环节
                  </p>
                ) : (
                  columnIssues.map((issue: IssueInfo) => (
                    <IssueCard
                      key={issue.id}
                      issue={issue}
                      checked={selectedSet.has(issue.id)}
                      highRisk={highRiskByKey.get(issue.domainKey)}
                      onCheckedChange={(checked: boolean) =>
                        onToggleSelect(issue.id, checked)
                      }
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
};

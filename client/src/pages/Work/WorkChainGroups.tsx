import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import type { DomainInfo, IssueInfo } from '@shared/api.interface';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  CodePlate,
  DomainChip,
  StatusBadge,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import { IssueCard } from './IssueCard';
import { isIssueOverdue } from './work-types';

interface WorkChainGroupsProps {
  issues: IssueInfo[];
  domains: DomainInfo[];
  selectedIds: string[];
  onToggleSelect: (id: string, checked: boolean) => void;
}

interface ChainGroup {
  chainId: string;
  chainCode: string;
  chainTitle: string;
  issues: IssueInfo[];
}

export const WorkChainGroups: React.FC<WorkChainGroupsProps> = ({
  issues,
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

  const groups = useMemo<ChainGroup[]>(() => {
    const map = new Map<string, ChainGroup>();
    issues.forEach((issue: IssueInfo) => {
      const existing = map.get(issue.chainId);
      if (existing) {
        existing.issues.push(issue);
      } else {
        map.set(issue.chainId, {
          chainId: issue.chainId,
          chainCode: issue.chainCode,
          chainTitle: issue.chainTitle,
          issues: [issue],
        });
      }
    });
    const list: ChainGroup[] = Array.from(map.values());
    list.forEach((group: ChainGroup) => {
      group.issues.sort((a: IssueInfo, b: IssueInfo) => a.seq - b.seq);
    });
    list.sort((a: ChainGroup, b: ChainGroup) => a.chainCode.localeCompare(b.chainCode, 'zh-CN'));
    return list;
  }, [issues]);

  return (
    <div className="space-y-3">
      {groups.map((group: ChainGroup) => (
        <section
          key={group.chainId}
          aria-label={`任务链 ${group.chainCode}`}
          className="overflow-hidden rounded-md border border-border bg-card shadow-xs"
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <CodePlate code={group.chainCode} />
              <span className="truncate text-[13px] font-medium text-foreground">
                {group.chainTitle}
              </span>
              <span className="tnum text-[11px] text-muted-foreground">
                {group.issues.length} 个环节
              </span>
            </div>
            <Link
              to={`/chains/${group.chainId}`}
              className="inline-flex h-7 shrink-0 items-center rounded-md border border-border px-2 text-[12px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
            >
              查看链条
            </Link>
          </header>
          <div className="space-y-2 p-2 md:hidden">
            {group.issues.map((issue: IssueInfo) => (
              <IssueCard
                key={issue.id}
                issue={issue}
                checked={selectedSet.has(issue.id)}
                highRisk={highRiskByKey.get(issue.domainKey)}
                onCheckedChange={(checked: boolean) => onToggleSelect(issue.id, checked)}
              />
            ))}
          </div>
          <div className="kanban-scroll hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] text-muted-foreground">
                  <th scope="col" className="w-9 px-2 py-1.5">
                    <span className="sr-only">选择</span>
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    工单号
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    标题
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    域
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    状态
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    承接方
                  </th>
                  <th scope="col" className="px-2 py-1.5 font-medium">
                    SLA
                  </th>
                </tr>
              </thead>
              <tbody>
                {group.issues.map((issue: IssueInfo) => {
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
                        <span
                          className="block truncate text-foreground"
                          title={issue.assigneeLabel}
                        >
                          {issue.assigneeLabel}
                        </span>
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
        </section>
      ))}
    </div>
  );
};

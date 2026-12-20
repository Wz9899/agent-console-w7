import React from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import type { IssueInfo } from '@shared/api.interface';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  CodePlate,
  DomainChip,
  GateBar,
  StatusBadge,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import { isIssueOverdue } from './work-types';

interface IssueCardProps {
  issue: IssueInfo;
  checked: boolean;
  highRisk?: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export const IssueCard: React.FC<IssueCardProps> = ({
  issue,
  checked,
  highRisk,
  onCheckedChange,
}) => {
  const overdue = isIssueOverdue(issue);

  return (
    <div
      className={cn(
        'rounded-md border border-border bg-card shadow-xs transition-colors duration-150 hover:border-primary hover:bg-accent',
        checked && 'border-l-[3px] border-l-primary bg-primary/5 hover:bg-primary/10',
      )}
    >
      <div className="flex items-start gap-2 p-2.5">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          aria-label={`选择 ${issue.code} ${issue.title}`}
          className="mt-0.5"
        />
        <Link
          to={`/issues/${issue.id}`}
          className="min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <CodePlate code={issue.code} />
            <StatusBadge status={issue.status} />
            {issue.requiresApproval ? (
              <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-1.5 py-0.5 text-[11px] text-status-warning">
                需审批
              </span>
            ) : null}
          </div>

          <p className="mt-1.5 break-words text-[13px] font-medium leading-snug text-foreground">
            {issue.title}
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DomainChip name={issue.domainName} highRisk={highRisk} />
            <span
              className="max-w-[140px] truncate text-[11px] text-muted-foreground"
              title={issue.assigneeLabel}
            >
              {issue.assigneeLabel}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <GateBar required={issue.credentialsRequired} values={issue.credentials} />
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
          </div>
        </Link>
      </div>
    </div>
  );
};

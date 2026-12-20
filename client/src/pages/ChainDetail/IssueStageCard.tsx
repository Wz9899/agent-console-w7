import React from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import type { IssueInfo } from '@shared/api.interface';
import {
  AssigneeTypeBadge,
  CodePlate,
  DomainChip,
  GateBar,
  StatusBadge,
} from '@client/src/components/console/shared';
import { BREAKPOINT_LABELS, getIssueBreakpoint, isIssueOverdue } from './chain-utils';

interface IssueStageCardProps {
  issue: IssueInfo;
  dependsOnCodes: string[];
  isLast: boolean;
}

export const IssueStageCard: React.FC<IssueStageCardProps> = ({
  issue,
  dependsOnCodes,
  isLast,
}) => {
  const overdue = isIssueOverdue(issue);
  const breakpoint = getIssueBreakpoint(issue);

  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[11px] font-semibold text-foreground">
          {issue.seq}
        </span>
        {isLast ? null : <span className="mt-1 w-px flex-1 bg-border" aria-hidden />}
      </div>

      <Link
        to={`/issues/${issue.id}`}
        className="mb-3 block min-w-0 flex-1 rounded-md border border-border bg-card p-3 shadow-xs transition-colors duration-150 hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <CodePlate code={issue.code} />
          <StatusBadge status={issue.status} />
          <DomainChip name={issue.domainName} />
          <AssigneeTypeBadge type={issue.assigneeType} />
          {issue.requiresApproval ? (
            <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-1.5 py-0.5 text-[11px] text-status-warning">
              需审批
              {issue.approvalLevel > 0 ? (
                <span className="tnum ml-1">· 已过 {issue.approvalLevel} 级</span>
              ) : null}
            </span>
          ) : null}
          {breakpoint ? (
            <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
              断点 · {BREAKPOINT_LABELS[breakpoint]}
            </span>
          ) : null}
          {overdue ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-danger">
              <Clock className="h-3 w-3" />
              SLA 逾期
            </span>
          ) : null}
        </div>

        <p className="mt-1.5 break-words text-[14px] font-medium leading-snug text-foreground">
          {issue.title}
        </p>
        {issue.description ? (
          <p className="mt-1 break-words text-[12px] text-muted-foreground">
            {issue.description}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
          <span>
            前置：
            <span className="tnum text-foreground">
              {dependsOnCodes.length > 0 ? dependsOnCodes.join('、') : '无'}
            </span>
          </span>
          <span>
            承接方：<span className="text-foreground">{issue.assigneeLabel}</span>
            {issue.assigneeType === 'hybrid' ? (
              <span className="ml-1 text-[11px]">（人机协同，由拍板人决定交付）</span>
            ) : null}
          </span>
          <span className="inline-flex items-center gap-1">
            凭证：
            <GateBar required={issue.credentialsRequired} values={issue.credentials} />
          </span>
        </div>

        {issue.rejectionReason ? (
          <p className="mt-1.5 break-words text-[12px] text-status-danger">
            退回原因：{issue.rejectionReason}
          </p>
        ) : null}
      </Link>
    </li>
  );
};

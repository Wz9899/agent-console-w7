import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CalendarClock, Clock, Pencil } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import type { IssueInfo, RouteScore, UpstreamRef } from '@shared/api.interface';
import {
  AssigneeTypeBadge,
  CodePlate,
  DomainChip,
  ScoreBar,
  StatusBadge,
  fmtDateTime,
} from '@client/src/components/console/shared';

export interface IssueHeaderProps {
  issue: IssueInfo;
  highRisk: boolean;
  upstream: UpstreamRef[];
  deciderName: string;
  canEdit?: boolean;
  onEdit?: () => void;
}

export const IssueHeader: React.FC<IssueHeaderProps> = ({
  issue,
  highRisk,
  upstream,
  deciderName,
  canEdit = false,
  onEdit,
}) => {
  const closed: boolean = issue.status === 'done' || issue.status === 'cancelled';
  let hasDue: boolean = false;
  let overdue: boolean = false;
  if (issue.slaDueAt) {
    const due: Date = new Date(issue.slaDueAt);
    hasDue = !Number.isNaN(due.getTime());
    overdue = hasDue && !closed && due.getTime() < Date.now();
  }

  let slaText: string = '未设定';
  let slaTone: string = 'border-border bg-muted text-muted-foreground';
  if (hasDue && closed) {
    slaText = '已结束';
    slaTone = 'border-border bg-muted text-muted-foreground';
  } else if (hasDue && overdue) {
    slaText = '已逾期';
    slaTone = 'border-status-danger/40 bg-status-danger/10 text-status-danger';
  } else if (hasDue) {
    slaText = '未逾期';
    slaTone = 'border-status-success/40 bg-status-success/10 text-status-success';
  }

  const score: RouteScore | null = issue.routeScore;
  const blocked: boolean = issue.blocked || issue.status === 'blocked';
  const upstreamText: string =
    upstream.length > 0
      ? upstream.map((item: UpstreamRef) => `${item.code} ${item.title}`).join('、')
      : '等待前置环节收口后自动解锁';

  return (
    <div className="space-y-3">
      <Link
        to={`/chains/${issue.chainId}`}
        className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" />
        <span className="shrink-0">返回链详情</span>
        <span className="tnum text-[12px]">{issue.chainCode}</span>
        <span className="max-w-[240px] truncate text-[12px]">{issue.chainTitle}</span>
      </Link>

      <section className="rise rounded-md border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CodePlate code={issue.code} />
            <StatusBadge status={issue.status} />
            <DomainChip name={issue.domainName || '未归属域'} highRisk={highRisk} />
            {issue.requiresApproval ? (
              <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
                需审批
              </span>
            ) : null}
            {issue.domainKey ? (
              <span className="font-mono text-[11px] text-muted-foreground">{issue.domainKey}</span>
            ) : null}
          </div>
          {canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-[12px]"
              onClick={() => onEdit?.()}
            >
              <Pencil className="h-3.5 w-3.5" />
              编辑环节
            </Button>
          ) : null}
        </div>

        <h1 className="font-display mt-2 break-words text-xl font-bold leading-tight text-foreground md:text-2xl">
          {issue.title}
        </h1>
        {issue.description ? (
          <p className="mt-1.5 break-words text-[13px] text-muted-foreground">{issue.description}</p>
        ) : null}
        {issue.domainChangedAt ? (
          <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            域变更时间：<span className="tnum">{fmtDateTime(issue.domainChangedAt)}</span>
          </p>
        ) : null}

        {issue.rejectionReason ? (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-status-danger/40 bg-status-danger/5 px-3 py-2 text-[13px] text-status-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 break-words">
              <span className="font-medium">退回原因：</span>
              {issue.rejectionReason}
            </p>
          </div>
        ) : null}

        {blocked ? (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-[13px] text-status-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 break-words">
              <span className="font-medium">被前置卡住：</span>
              {upstreamText}
            </p>
          </div>
        ) : null}

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="rounded-md border border-border bg-background/50 p-3">
            <p className="text-[11px] font-medium text-muted-foreground">承接方</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <AssigneeTypeBadge type={issue.assigneeType} />
              {issue.assigneeLabel ? (
                <span className="break-words text-[13px] font-medium text-foreground">
                  {issue.assigneeLabel}
                </span>
              ) : null}
            </div>
            {issue.deciderMemberId ? (
              <p className="mt-1 text-[12px] text-muted-foreground">
                拍板人：{deciderName || '已指定'}
              </p>
            ) : null}
          </div>

          <div className="rounded-md border border-border bg-background/50 p-3">
            <p className="text-[11px] font-medium text-muted-foreground">SLA 截止</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="tnum text-[13px] text-foreground">{fmtDateTime(issue.slaDueAt)}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${slaTone}`}
              >
                {slaText}
              </span>
            </div>
            {issue.completedAt ? (
              <p className="tnum mt-1 text-[12px] text-muted-foreground">
                收口于 {fmtDateTime(issue.completedAt)}
              </p>
            ) : null}
          </div>

          <div className="rounded-md border border-border bg-background/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-muted-foreground">路由得分</p>
              {score ? (
                <span className="tnum text-lg font-semibold leading-none text-foreground">
                  {score.total}
                </span>
              ) : (
                <span className="text-[12px] text-muted-foreground">未打分</span>
              )}
            </div>
            {score ? (
              <>
                <div className="mt-2 space-y-1.5">
                  <ScoreBar label="能力" value={score.capability} />
                  <ScoreBar label="成功率" value={score.success} color="bg-status-info" />
                  <ScoreBar label="余量" value={score.capacity} color="bg-status-success" />
                </div>
                {score.reason ? (
                  <p className="mt-2 break-words text-[11px] text-muted-foreground">{score.reason}</p>
                ) : null}
              </>
            ) : (
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                指派后生成能力 / 成功率 / 余量拆解。
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

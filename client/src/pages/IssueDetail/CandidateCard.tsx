import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { CandidateItem } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { ScoreBar } from '@client/src/components/console/shared';
import type { AssignPlan } from './candidatePlan';

export interface CandidateCardProps {
  candidate: CandidateItem;
  plan: AssignPlan;
  pending: boolean;
  disabled: boolean;
  onAssign: (plan: AssignPlan) => void;
}

export const CandidateCard: React.FC<CandidateCardProps> = ({
  candidate,
  plan,
  pending,
  disabled,
  onAssign,
}) => {
  const actionText: string =
    candidate.recommendedAction === 'direct'
      ? '建议直接指派'
      : candidate.recommendedAction === 'hybrid'
        ? '建议人机协同'
        : '不可指派';
  const actionTone: string =
    candidate.recommendedAction === 'direct'
      ? 'text-status-success'
      : candidate.recommendedAction === 'hybrid'
        ? 'text-primary'
        : 'text-status-danger';

  return (
    <div className="flex min-w-0 flex-col rounded-md border border-border bg-background/50 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className={
              candidate.kind === 'agent'
                ? 'inline-flex items-center rounded-full border border-foreground/30 bg-foreground px-2 py-0.5 text-[11px] font-medium text-card'
                : 'inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground'
            }
          >
            {candidate.kind === 'agent' ? '智能体' : '人工'}
          </span>
          <span className="break-words text-[13px] font-semibold text-foreground">
            {candidate.name}
          </span>
          <span
            className={
              candidate.eligible
                ? 'rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 text-[11px] text-status-success'
                : 'rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground'
            }
          >
            {candidate.eligible ? '可承接' : '不满足'}
          </span>
        </div>
        <span className="tnum shrink-0 text-base font-semibold leading-none text-foreground">
          {candidate.score.total}
        </span>
      </div>

      <p className="mt-1 break-words text-[11px] text-muted-foreground">{candidate.subtitle}</p>
      {candidate.crossDomain ? (
        <p className="mt-1.5 rounded-md border border-status-warning/40 bg-status-warning/10 px-2 py-1 text-[11px] font-medium text-status-warning">
          跨域指派（该 agent 未声明覆盖此域）
        </p>
      ) : null}
      {candidate.domains.length > 0 ? (
        <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
          覆盖域：{candidate.domains.join('、')}
        </p>
      ) : null}

      <div className="mt-2 space-y-1.5">
        <ScoreBar label="能力" value={candidate.score.capability} />
        <ScoreBar label="成功率" value={candidate.score.success} color="bg-status-info" />
        <ScoreBar label="余量" value={candidate.score.capacity} color="bg-status-success" />
      </div>
      {candidate.score.reason ? (
        <p className="mt-1.5 break-words text-[11px] text-muted-foreground">
          {candidate.score.reason}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className={`font-medium ${actionTone}`}>{actionText}</span>
        {candidate.recommendedAction === 'hybrid' && candidate.hybridDecider ? (
          <span className="text-muted-foreground">
            · {candidate.hybridDecider.name} 拍板（{candidate.hybridDecider.action}）
          </span>
        ) : null}
      </div>

      {candidate.blockers.length > 0 ? (
        <ul className="mt-2 space-y-1 rounded-md border border-status-danger/30 bg-status-danger/5 p-2">
          {candidate.blockers.map((blocker: string) => (
            <li key={blocker} className="flex items-start gap-1.5 text-[11px] text-status-danger">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{blocker}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-2.5">
        <Button
          size="sm"
          className="w-full"
          disabled={plan.dto === null || plan.disabledReason !== '' || disabled}
          onClick={() => onAssign(plan)}
        >
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              指派中...
            </>
          ) : (
            plan.label
          )}
        </Button>
        {plan.disabledReason !== '' ? (
          <p className="mt-1 text-[11px] text-muted-foreground">{plan.disabledReason}</p>
        ) : null}
      </div>
    </div>
  );
};

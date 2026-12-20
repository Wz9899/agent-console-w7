import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  ISSUE_STATUS_LABELS,
  MEMBER_ROLE_LABELS,
  type AssignIssueRequest,
  type CandidateItem,
  type CandidateResponse,
  type IssueDetailResponse,
  type IssueInfo,
  type MemberInfo,
} from '@shared/api.interface';
import {
  assignIssue,
  getErrorMessage,
  getIssueCandidates,
} from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { EmptyState, ErrorBlock } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { CandidateCard } from './CandidateCard';
import { buildAssignPlan, type AssignPlan } from './candidatePlan';
import { Panel } from './Panel';

export interface AssignPanelProps {
  issue: IssueInfo;
  canDispatch: boolean;
  isAdmin: boolean;
  members: MemberInfo[];
  membersLoading: boolean;
}

interface AssignVariables {
  dto: AssignIssueRequest;
  successText: string;
  key: string;
}

export const AssignPanel: React.FC<AssignPanelProps> = ({
  issue,
  canDispatch,
  isAdmin,
  members,
  membersLoading,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [manualMemberId, setManualMemberId] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [showAllAgents, setShowAllAgents] = useState(false);

  const isReassign: boolean = issue.status === 'in_progress' && issue.assigneeType !== '';
  const assignable: boolean =
    (issue.status === 'pending' || issue.status === 'in_progress') && canDispatch;

  const candidatesQuery = useQuery({
    queryKey: ['issue-candidates', issue.id, isAdmin && showAllAgents ? 'all' : 'domain'],
    queryFn: () => getIssueCandidates(issue.id, isAdmin && showAllAgents),
    enabled: assignable,
  });

  const assignMutation = useMutation({
    mutationFn: (variables: AssignVariables) => assignIssue(issue.id, variables.dto),
    retry: false,
    onSuccess: (data: IssueDetailResponse, variables: AssignVariables) => {
      queryClient.setQueryData(['issue', issue.id], data);
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['issue-candidates', issue.id] });
      toast.success(variables.successText);
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '指派失败'));
    },
  });

  const pendingKey: string | null =
    assignMutation.isPending && assignMutation.variables ? assignMutation.variables.key : null;

  const handleAssignPlan = (plan: AssignPlan): void => {
    if (!plan.dto || plan.disabledReason !== '') {
      if (plan.disabledReason !== '') toast.error(plan.disabledReason);
      return;
    }
    if (!guardWrite()) return;
    assignMutation.mutate({ dto: plan.dto, successText: plan.successText, key: plan.key });
  };

  let blockedText: string = '';
  if (issue.status === 'done') blockedText = '环节已收口，无需指派。';
  else if (issue.status === 'cancelled') blockedText = '环节已作废，无需指派。';
  else if (issue.status !== 'pending' && issue.status !== 'in_progress') {
    blockedText = `当前状态「${ISSUE_STATUS_LABELS[issue.status]}」，仅待分派或执行中环节可指派/改派。`;
  } else if (!canDispatch) {
    blockedText = '仅组长、管理员或提单人可指派或改派环节。';
  }

  const coveringMembers: MemberInfo[] = members.filter((member: MemberInfo) =>
    member.domains.includes(issue.domainKey),
  );

  const handleManualAssign = (): void => {
    if (!manualMemberId || assignMutation.isPending) return;
    if (!guardWrite()) return;
    const chosen: MemberInfo | undefined = members.find(
      (member: MemberInfo) => member.id === manualMemberId,
    );
    const trimmed: string = manualReason.trim();
    const dto: AssignIssueRequest = {
      assigneeType: 'human',
      memberId: manualMemberId,
      reason: trimmed || undefined,
    };
    assignMutation.mutate({
      dto,
      successText: `已指派给 ${chosen?.name ?? '所选成员'}`,
      key: 'manual',
    });
  };

  const candidatesData: CandidateResponse | undefined = candidatesQuery.data;
  const visibleCandidates: CandidateItem[] = candidatesData
    ? candidatesData.candidates.filter((candidate: CandidateItem) => {
        if (candidate.kind !== 'agent') return true;
        if (candidate.meta.status !== 'listed') return false;
        return !candidate.blockers.some(
          (blocker: string) =>
            blocker.includes('未通过三验') || blocker.includes('硬闸未过'),
        );
      })
    : [];
  const toDisplayPlan = (plan: AssignPlan): AssignPlan =>
    isReassign
      ? {
          ...plan,
          label: plan.label.replace(/指派/g, '改派'),
          successText: plan.successText.replace(/指派/g, '改派'),
        }
      : plan;
  const plans: AssignPlan[] = visibleCandidates.map((candidate: CandidateItem) =>
    toDisplayPlan(buildAssignPlan(candidate, visibleCandidates)),
  );

  return (
    <Panel
      title={isReassign ? '改派承接方' : '指派承接方'}
      icon={<UserCheck className="h-4 w-4" />}
      extra={
        issue.routeScore ? (
          <span className="tnum text-[11px] text-muted-foreground">
            当前得分 {issue.routeScore.total}
          </span>
        ) : null
      }
    >
      {blockedText !== '' ? (
        <p className="text-[13px] text-muted-foreground">{blockedText}</p>
      ) : (
        <div className="space-y-3">
          {isAdmin ? (
            <label
              htmlFor="assign-show-all-agents"
              className="flex cursor-pointer flex-wrap items-center gap-2 rounded-md border border-dashed border-border bg-background/50 px-2.5 py-2 text-[12px] text-foreground"
            >
              <Checkbox
                id="assign-show-all-agents"
                aria-label="显示全部已上架 agent"
                checked={showAllAgents}
                onCheckedChange={(checked) => setShowAllAgents(checked === true)}
              />
              显示全部已上架 agent
              <span className="text-[11px] text-muted-foreground">
                跨域候选会标注“该 agent 未声明覆盖此域”，仅管理员可指派
              </span>
            </label>
          ) : null}
          {candidatesQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : candidatesQuery.isError ? (
            <ErrorBlock
              message={getErrorMessage(candidatesQuery.error, '加载路由候选失败')}
              onRetry={() => {
                void candidatesQuery.refetch();
              }}
            />
          ) : candidatesData ? (
            <>
              {candidatesData.notice ? (
                <p className="break-words rounded-md border border-border bg-background/50 p-2.5 text-[12px] text-muted-foreground">
                  {candidatesData.notice}
                </p>
              ) : null}
              <p className="tnum text-[11px] text-muted-foreground">
                准入阈值 {candidatesData.threshold} · 权重 能力 {candidatesData.weights.capability} /
                成功率 {candidatesData.weights.success} / 余量 {candidatesData.weights.capacity}
              </p>
              <p className="text-[11px] text-muted-foreground">
                候选包含覆盖成员与已上架且通过三验的智能体；未上架智能体不会进入候选集。
                {isAdmin && showAllAgents ? ' 当前已显示全部已上架 agent（含跨域候选）。' : ''}
              </p>
              {visibleCandidates.length === 0 ? (
                <EmptyState
                  title="暂无可用候选"
                  description="该域暂无覆盖的智能体或成员，可前往团队补充画像与绑定。"
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/team">前往团队</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-2.5 xl:grid-cols-2">
                  {visibleCandidates.map((candidate: CandidateItem, index: number) => {
                    const plan: AssignPlan =
                      plans[index] ?? toDisplayPlan(buildAssignPlan(candidate, visibleCandidates));
                    return (
                      <CandidateCard
                        key={plan.key}
                        candidate={candidate}
                        plan={plan}
                        pending={pendingKey === plan.key}
                        disabled={assignMutation.isPending}
                        onAssign={handleAssignPlan}
                      />
                    );
                  })}
                </div>
              )}
            </>
          ) : null}

          <div className="border-t border-border pt-3">
            <p className="text-[12px] font-medium text-foreground">手动指派人工成员</p>
            {membersLoading ? (
              <Skeleton className="mt-2 h-9 w-full" />
            ) : coveringMembers.length === 0 ? (
              <p className="mt-1.5 text-[12px] text-muted-foreground">
                暂无覆盖本域的成员，可前往{' '}
                <Link to="/team" className="text-primary underline underline-offset-2">
                  团队
                </Link>{' '}
                补充成员画像。
              </p>
            ) : (
              <div className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
                <Select
                  value={manualMemberId}
                  onValueChange={(value: string) => setManualMemberId(value)}
                >
                  <SelectTrigger className="w-full" aria-label="选择人工成员">
                    <SelectValue placeholder="选择成员" />
                  </SelectTrigger>
                  <SelectContent>
                    {coveringMembers.map((member: MemberInfo) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name} · {MEMBER_ROLE_LABELS[member.role]} · 负荷 {member.load}/
                        {member.capacity}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={manualReason}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setManualReason(event.target.value)
                  }
                  placeholder="指派理由（可选）"
                  aria-label="指派理由"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!manualMemberId || assignMutation.isPending}
                  onClick={handleManualAssign}
                >
                  {pendingKey === 'manual' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      指派中...
                    </>
                  ) : (
                    '确认指派'
                  )}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
};

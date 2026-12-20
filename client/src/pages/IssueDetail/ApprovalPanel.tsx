import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  APPROVAL_LEVEL_LABELS,
  type ApprovalInfo,
  type ApprovalStatus,
  type IssueDetailResponse,
  type IssueInfo,
  type MemberRole,
} from '@shared/api.interface';
import { approveIssue, getErrorMessage } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { ApproverLevelBadge, fmtDateTime } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Panel } from './Panel';

export interface ApprovalPanelProps {
  issue: IssueInfo;
  approvals: ApprovalInfo[];
  canApprove: boolean;
  role: MemberRole;
}

const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
};

const APPROVAL_STATUS_STYLE: Record<ApprovalStatus, string> = {
  pending: 'border-status-warning/50 bg-status-warning/10 text-status-warning',
  approved: 'border-status-success/40 bg-status-success/10 text-status-success',
  rejected: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
};

interface ApproveVariables {
  action: 'approve' | 'reject';
  comment: string;
}

export const ApprovalPanel: React.FC<ApprovalPanelProps> = ({
  issue,
  approvals,
  canApprove,
  role,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [dialogAction, setDialogAction] = useState<'approve' | 'reject' | null>(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState('');

  const waiting: boolean = issue.status === 'waiting_approval';
  const currentLevel: 'leader' | 'admin' = issue.approvalLevel === 2 ? 'admin' : 'leader';
  const canAct: boolean =
    waiting &&
    canApprove &&
    (currentLevel === 'admin' ? role === 'admin' : role === 'leader' || role === 'admin');

  const approveMutation = useMutation({
    mutationFn: (variables: ApproveVariables) =>
      approveIssue(issue.id, variables.action, variables.comment),
    retry: false,
    onSuccess: (data: IssueDetailResponse, variables: ApproveVariables) => {
      queryClient.setQueryData(['issue', issue.id], data);
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      if (variables.action === 'reject') {
        toast.success('已驳回该环节');
      } else if (data.issue.status === 'waiting_approval') {
        toast.success('本级审批通过，已转下一级审批');
      } else {
        toast.success('审批通过，环节已收口');
      }
      setDialogAction(null);
      setComment('');
      setCommentError('');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '审批操作失败'));
    },
  });

  const openDialog = (action: 'approve' | 'reject'): void => {
    if (!guardWrite()) return;
    setDialogAction(action);
    setComment('');
    setCommentError('');
  };

  const closeDialog = (): void => {
    setDialogAction(null);
    setCommentError('');
  };

  const handleDecision = (action: 'approve' | 'reject'): void => {
    if (approveMutation.isPending) return;
    if (!guardWrite()) return;
    const trimmed: string = comment.trim();
    if (action === 'reject' && !trimmed) {
      setCommentError('驳回必须填写审批意见');
      return;
    }
    setCommentError('');
    approveMutation.mutate({ action, comment: trimmed });
  };

  let waitingNote: string = '';
  if (waiting) {
    if (currentLevel === 'admin' && role !== 'admin') {
      waitingNote = '管理员级审批仅管理员可操作，当前仅可查看审批进度。';
    } else if (!canApprove) {
      waitingNote = '当前角色无审批权限，仅可查看审批进度。';
    }
  }

  return (
    <Panel
      title="审批"
      icon={<ShieldCheck className="h-4 w-4" />}
      extra={
        waiting ? (
          <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
            待 {APPROVAL_LEVEL_LABELS[currentLevel]}
          </span>
        ) : null
      }
    >
      <div className="space-y-3">
        {approvals.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {waiting
              ? '审批记录生成中。'
              : issue.requiresApproval
                ? '尚未进入审批：凭证齐全提交后由组长级开始审批。'
                : '该环节无需审批，无审批记录。'}
          </p>
        ) : (
          <ul className="space-y-2">
            {approvals.map((approval: ApprovalInfo) => (
              <li
                key={approval.id}
                className="rounded-md border border-border bg-background/50 p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ApproverLevelBadge level={approval.level} />
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${APPROVAL_STATUS_STYLE[approval.status]}`}
                    >
                      {APPROVAL_STATUS_LABELS[approval.status]}
                    </span>
                  </div>
                  <span className="tnum text-[11px] text-muted-foreground">
                    {fmtDateTime(approval.decidedAt ?? approval.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  审批人：{approval.approverName || (approval.status === 'pending' ? '待指定' : '—')}
                </p>
                {approval.comment ? (
                  <p className="mt-1 break-words rounded bg-muted/60 px-2 py-1 text-[12px] text-foreground">
                    意见：{approval.comment}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {waitingNote !== '' ? <p className="text-[12px] text-muted-foreground">{waitingNote}</p> : null}

        {canAct ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => openDialog('approve')}>
              通过
            </Button>
            <Button size="sm" variant="destructive" onClick={() => openDialog('reject')}>
              驳回
            </Button>
          </div>
        ) : null}
      </div>

      <Dialog
        open={dialogAction !== null}
        onOpenChange={(open: boolean) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent>
          {dialogAction ? (
            <>
              <DialogHeader>
                <DialogTitle>{dialogAction === 'reject' ? '驳回环节' : '通过审批'}</DialogTitle>
                <DialogDescription>
                  {dialogAction === 'reject'
                    ? `驳回后 ${issue.code} 将退回执行方，必须填写驳回原因。`
                    : currentLevel === 'leader'
                      ? `${issue.code} 组长级通过后转管理员级审批。`
                      : `${issue.code} 管理员级通过后环节收口。`}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <label
                  htmlFor="approval-comment"
                  className="block text-[13px] font-medium text-foreground"
                >
                  审批意见{dialogAction === 'reject' ? '（必填）' : '（可选）'}
                </label>
                <Textarea
                  id="approval-comment"
                  value={comment}
                  onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                    setComment(event.target.value)
                  }
                  placeholder={dialogAction === 'reject' ? '填写驳回原因' : '填写审批意见（可选）'}
                  aria-label="审批意见"
                  aria-invalid={commentError !== ''}
                />
                {commentError !== '' ? (
                  <p className="text-[12px] text-status-danger" role="alert">
                    {commentError}
                  </p>
                ) : null}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={closeDialog}
                  disabled={approveMutation.isPending}
                >
                  取消
                </Button>
                {dialogAction === 'reject' ? (
                  <Button
                    variant="destructive"
                    onClick={() => handleDecision('reject')}
                    disabled={approveMutation.isPending}
                  >
                    {approveMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        提交中...
                      </>
                    ) : (
                      '确认驳回'
                    )}
                  </Button>
                ) : (
                  <Button
                    onClick={() => handleDecision('approve')}
                    disabled={approveMutation.isPending}
                  >
                    {approveMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        提交中...
                      </>
                    ) : (
                      '确认通过'
                    )}
                  </Button>
                )}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </Panel>
  );
};

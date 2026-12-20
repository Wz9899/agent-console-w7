import React, { useEffect, useMemo, useState } from 'react';
import type { IssueInfo } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Textarea } from '@client/src/components/ui/textarea';
import { ErrorBlock } from '@client/src/components/console/shared';

const REWORKABLE_STATUSES: string[] = ['done', 'rejected', 'rework'];

interface ReworkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issues: IssueInfo[];
  submitting: boolean;
  error: string | null;
  onSubmit: (issueId: string, reason: string) => void;
}

export const ReworkDialog: React.FC<ReworkDialogProps> = ({
  open,
  onOpenChange,
  issues,
  submitting,
  error,
  onSubmit,
}) => {
  const [issueId, setIssueId] = useState<string | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!open) return;
    setIssueId(undefined);
    setReason('');
    setLocalError('');
  }, [open]);

  const eligibleIssues = useMemo<IssueInfo[]>(
    () => issues.filter((issue: IssueInfo) => REWORKABLE_STATUSES.includes(issue.status)),
    [issues],
  );

  const handleSubmit = (): void => {
    if (!issueId) {
      setLocalError('请选择要返工的环节');
      return;
    }
    const text = reason.trim();
    if (!text) {
      setLocalError('请填写返工原因');
      return;
    }
    setLocalError('');
    onSubmit(issueId, text);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-base">发起返工</DialogTitle>
          <DialogDescription>
            选择有问题的环节并填写原因：该环节回到返工中，下游环节会级联作废。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <span className="text-[12px] font-medium text-foreground">返工环节</span>
            <Select
              value={issueId}
              onValueChange={(value: string) => {
                setIssueId(value);
                if (localError) setLocalError('');
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="选择返工环节"
                className="h-8 w-full text-[12px]"
              >
                <SelectValue
                  placeholder={
                    eligibleIssues.length === 0
                      ? '暂无可返工环节'
                      : '选择已收口或退回的环节'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {eligibleIssues.map((issue: IssueInfo) => (
                  <SelectItem key={issue.id} value={issue.id}>
                    {issue.code} · {issue.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label htmlFor="rework-reason" className="text-[12px] font-medium text-foreground">
              返工原因
            </label>
            <Textarea
              id="rework-reason"
              value={reason}
              onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
                setReason(event.target.value);
                if (localError) setLocalError('');
              }}
              placeholder="写清问题与需要重做的内容"
              className="min-h-20 text-[13px]"
              maxLength={1000}
              aria-invalid={localError ? true : undefined}
            />
          </div>

          {localError ? <p className="text-[12px] text-status-danger">{localError}</p> : null}
          {error ? <ErrorBlock message={error} /> : null}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            size="sm"
            disabled={submitting || eligibleIssues.length === 0}
            onClick={handleSubmit}
          >
            {submitting ? '提交中...' : '确认返工'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { IssueInfo } from '@shared/api.interface';
import { acceptIssue, getErrorMessage } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Textarea } from '@client/src/components/ui/textarea';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Panel } from './Panel';

export const AcceptancePanel: React.FC<{ issue: IssueInfo; canAccept: boolean }> = ({
  issue,
  canAccept,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [comment, setComment] = useState('');

  const mutation = useMutation({
    mutationFn: (action: 'accept' | 'reject') => acceptIssue(issue.id, action, comment),
    retry: false,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      toast.success(data.message);
      setComment('');
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, '验收失败')),
  });

  if (issue.status !== 'waiting_acceptance' || !canAccept) return null;

  return (
    <Panel title="人工验收" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
      <p className="text-[12px] text-muted-foreground">
        智能体已交凭证，验收通过才收口；不通过就写原因退回，它会重做。
      </p>
      <Textarea
        className="mt-2"
        rows={2}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="退回原因（通过可不填）"
      />
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          disabled={mutation.isPending}
          onClick={() => {
            if (guardWrite()) mutation.mutate('accept');
          }}
        >
          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
          验收通过
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={mutation.isPending || comment.trim() === ''}
          onClick={() => {
            if (guardWrite()) mutation.mutate('reject');
          }}
        >
          <XCircle className="mr-1 h-3.5 w-3.5" />
          退回
        </Button>
      </div>
    </Panel>
  );
};

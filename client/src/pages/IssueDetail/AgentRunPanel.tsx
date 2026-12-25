import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, Loader2, Play } from 'lucide-react';
import { toast } from 'sonner';
import type { IssueInfo, SubmitResult } from '@shared/api.interface';
import { getErrorMessage, runAgentOnIssue } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Panel } from './Panel';

export interface AgentRunPanelProps {
  issue: IssueInfo;
  canRun: boolean;
}

type RunResult = SubmitResult & { run: { agent: string; key: string; elapsedMs: number } };

export const AgentRunPanel: React.FC<AgentRunPanelProps> = ({ issue, canRun }) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const runnable =
    issue.assigneeType === 'agent' &&
    !!issue.assigneeAgentId &&
    ['in_progress', 'rejected', 'rework'].includes(issue.status) &&
    canRun;

  const mutation = useMutation({
    mutationFn: () => runAgentOnIssue(issue.id),
    retry: false,
    onSuccess: (data: RunResult) => {
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      toast.success(
        `「${data.run.agent}」跑完了（${(data.run.elapsedMs / 1000).toFixed(1)}s）：${data.message}`,
      );
    },
    onError: (error: unknown) => toast.error(getErrorMessage(error, '智能体执行失败')),
  });

  if (!runnable) return null;

  return (
    <Panel
      title="智能体执行"
      icon={<Bot className="h-3.5 w-3.5" />}
      extra={
        <Button
          size="sm"
          disabled={mutation.isPending || issue.status === 'waiting_approval'}
          onClick={() => {
            if (guardWrite()) mutation.mutate();
          }}
        >
          {mutation.isPending ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="mr-1 h-3.5 w-3.5" />
          )}
          让智能体执行
        </Button>
      }
    >
      <p className="text-[12px] text-muted-foreground">
        把环节标题和凭证要求发给承接的智能体，它的回答会写进凭证并直接过门禁。
        {mutation.isPending ? ' 正在执行，可能要十几秒……' : ''}
      </p>
    </Panel>
  );
};

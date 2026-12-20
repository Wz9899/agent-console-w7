import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Ban,
  CheckCircle2,
  RotateCcw,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  MEMBER_ROLE_LABELS,
  type IssueBatchResult,
  type MemberInfo,
} from '@shared/api.interface';
import {
  batchAssignIssues,
  batchStatusIssues,
  getErrorMessage,
  listMembers,
} from '@client/src/api/console';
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

interface WorkBatchBarProps {
  issueIds: string[];
  onClear: () => void;
}

export const WorkBatchBar: React.FC<WorkBatchBarProps> = ({ issueIds, onClear }) => {
  const queryClient = useQueryClient();
  const [memberId, setMemberId] = useState<string | undefined>(undefined);
  const [results, setResults] = useState<IssueBatchResult[] | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const membersQuery = useQuery({ queryKey: ['members'], queryFn: listMembers });
  const eligibleMembers = useMemo<MemberInfo[]>(
    () =>
      (membersQuery.data ?? []).filter((member: MemberInfo) => member.role !== 'requester'),
    [membersQuery.data],
  );

  const handleSettled = (list: IssueBatchResult[], label: string): void => {
    setResults(list);
    queryClient.invalidateQueries({ queryKey: ['issues'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['inbox'] });
    queryClient.invalidateQueries({ queryKey: ['chains'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
    const okCount = list.filter((item: IssueBatchResult) => item.ok).length;
    const failCount = list.length - okCount;
    if (failCount === 0) {
      toast.success(`${label}完成：成功 ${okCount} 条`);
    } else if (okCount === 0) {
      toast.error(`${label}失败：${list[0]?.message ?? '请查看逐条结果'}`);
    } else {
      toast.error(`${label}部分完成：成功 ${okCount} 条，失败 ${failCount} 条`);
    }
  };

  const resetMutation = useMutation({
    mutationFn: (ids: string[]) => batchStatusIssues(ids, 'reset'),
    retry: false,
    onSuccess: (list: IssueBatchResult[]) => handleSettled(list, '批量重置'),
    onError: (error: unknown) => {
      setResults(null);
      toast.error(getErrorMessage(error, '批量重置失败'));
    },
  });

  const assignMutation = useMutation({
    mutationFn: (payload: { ids: string[]; memberId: string }) =>
      batchAssignIssues(payload.ids, { assigneeType: 'human', memberId: payload.memberId }),
    retry: false,
    onSuccess: (list: IssueBatchResult[]) => handleSettled(list, '批量指派'),
    onError: (error: unknown) => {
      setResults(null);
      toast.error(getErrorMessage(error, '批量指派失败'));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (ids: string[]) => batchStatusIssues(ids, 'cancel'),
    retry: false,
    onSuccess: (list: IssueBatchResult[]) => {
      setCancelOpen(false);
      handleSettled(list, '批量作废');
    },
    onError: (error: unknown) => {
      setResults(null);
      toast.error(getErrorMessage(error, '批量作废失败'));
    },
  });

  const pending = resetMutation.isPending || assignMutation.isPending || cancelMutation.isPending;
  const okCount = results ? results.filter((item: IssueBatchResult) => item.ok).length : 0;

  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-foreground">
          已选 <span className="tnum">{issueIds.length}</span> 项
        </span>

        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1 text-[12px]"
          disabled={pending}
          onClick={() => resetMutation.mutate(issueIds)}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          批量重置
        </Button>

        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1 text-[12px] text-status-danger hover:text-status-danger"
          disabled={pending}
          onClick={() => setCancelOpen(true)}
        >
          <Ban className="h-3.5 w-3.5" />
          批量改状态：作废
        </Button>

        <div className="flex items-center gap-1.5">
          <Select value={memberId} onValueChange={setMemberId}>
            <SelectTrigger
              size="sm"
              aria-label="选择指派成员"
              className="h-8 w-[190px] text-[12px]"
            >
              <SelectValue
                placeholder={membersQuery.isLoading ? '成员加载中' : '选择人工成员'}
              />
            </SelectTrigger>
            <SelectContent>
              {eligibleMembers.map((member: MemberInfo) => (
                <SelectItem key={member.id} value={member.id}>
                  {member.name}（{MEMBER_ROLE_LABELS[member.role]}）
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="h-8 gap-1 text-[12px]"
            disabled={pending || !memberId}
            onClick={() => {
              if (memberId) assignMutation.mutate({ ids: issueIds, memberId });
            }}
          >
            <UserCheck className="h-3.5 w-3.5" />
            批量指派
          </Button>
        </div>

        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-8 gap-1 text-[12px]"
          disabled={pending}
          onClick={onClear}
        >
          <X className="h-3.5 w-3.5" />
          清除选择
        </Button>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-base">批量作废环节</DialogTitle>
            <DialogDescription>
              将已选的 <span className="tnum font-medium">{issueIds.length}</span>{' '}
              个环节状态改为已作废，已收口的环节会被跳过并逐条说明原因。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={cancelMutation.isPending}
              onClick={() => setCancelOpen(false)}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate(issueIds)}
            >
              {cancelMutation.isPending ? '处理中...' : '确认作废'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {results ? (
        <div className="mt-2 rounded-md border border-border bg-card p-2">
          <p className="mb-1 text-[11px] text-muted-foreground">
            逐条结果（成功 <span className="tnum">{okCount}</span>/{results.length}）
          </p>
          <ul className="space-y-0.5">
            {results.map((item: IssueBatchResult) => (
              <li key={item.issueId} className="flex items-start gap-1.5 text-[12px]">
                {item.ok ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-danger" />
                )}
                <span className="tnum shrink-0 font-medium text-foreground">
                  {item.code || item.issueId}
                </span>
                <span className={item.ok ? 'text-muted-foreground' : 'text-status-danger'}>
                  {item.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

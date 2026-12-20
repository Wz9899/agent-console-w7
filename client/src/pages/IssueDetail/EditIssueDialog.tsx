import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type {
  ChainDetailResponse,
  DomainInfo,
  IssueDetailResponse,
  IssueInfo,
  UpdateIssueRequest,
} from '@shared/api.interface';
import {
  getChainDetail,
  getErrorMessage,
  listDomains,
  updateIssue,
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
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { ErrorBlock } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';

const NO_DEPENDENCY = 'none';

export interface EditIssueDialogProps {
  issue: IssueInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const EditIssueDialog: React.FC<EditIssueDialogProps> = ({
  issue,
  open,
  onOpenChange,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [title, setTitle] = useState(issue.title);
  const [domainKey, setDomainKey] = useState(issue.domainKey);
  const [predecessorId, setPredecessorId] = useState(
    issue.dependsOn[0] ?? NO_DEPENDENCY,
  );
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(issue.title);
    setDomainKey(issue.domainKey);
    setPredecessorId(issue.dependsOn[0] ?? NO_DEPENDENCY);
    setErrorText('');
  }, [open, issue]);

  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });
  const chainQuery = useQuery({
    queryKey: ['chain', issue.chainId],
    queryFn: () => getChainDetail(issue.chainId),
    enabled: open,
  });

  const domains: DomainInfo[] = useMemo(
    () => (domainsQuery.data ?? []).filter((domain: DomainInfo) => domain.isActive || domain.key === issue.domainKey),
    [domainsQuery.data, issue.domainKey],
  );
  const chainDetail: ChainDetailResponse | undefined = chainQuery.data;
  const chainIssues: IssueInfo[] = chainDetail?.chain.issues ?? [];

  const cycleError: string = useMemo(() => {
    if (predecessorId === NO_DEPENDENCY) return '';
    if (predecessorId === issue.id) return '前置环节不能选择当前环节自己';
    const target = chainIssues.find((item: IssueInfo) => item.id === predecessorId);
    if (!target) return '前置环节不存在或不属于同一条链';
    const visited = new Set<string>();
    const stack: string[] = [target.id];
    while (stack.length > 0) {
      const currentId = stack.pop() as string;
      if (currentId === issue.id) {
        return '前置环节不能选择自己或下游环节，否则会形成循环依赖';
      }
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      const row = chainIssues.find((item: IssueInfo) => item.id === currentId);
      for (const dep of row?.dependsOn ?? []) stack.push(dep);
    }
    return '';
  }, [predecessorId, chainIssues, issue.id]);

  const editMutation = useMutation({
    mutationFn: (payload: UpdateIssueRequest) => updateIssue(issue.id, payload),
    retry: false,
    onSuccess: (detail: IssueDetailResponse) => {
      queryClient.setQueryData(['issue', issue.id], detail);
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['chains'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('环节已更新');
      onOpenChange(false);
    },
    onError: (error: unknown) => {
      setErrorText(getErrorMessage(error, '编辑环节失败'));
    },
  });

  const handleSubmit = (): void => {
    if (editMutation.isPending) return;
    if (!guardWrite()) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorText('环节标题不能为空');
      return;
    }
    if (cycleError) {
      setErrorText(cycleError);
      return;
    }
    const payload: UpdateIssueRequest = {
      title: trimmedTitle,
      domainKey,
      dependsOnIssueId: predecessorId === NO_DEPENDENCY ? null : predecessorId,
    };
    setErrorText('');
    editMutation.mutate(payload);
  };

  const selectedDomain = domains.find((item: DomainInfo) => item.key === domainKey);
  const domainChanged = domainKey !== issue.domainKey;
  const isClosed = issue.status === 'done' || issue.status === 'cancelled';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">编辑环节</DialogTitle>
          <DialogDescription>
            可修改环节标题、所属域与前置依赖。前置按依赖图校验，不能选择自己或下游环节。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="edit-issue-title" className="text-[12px] font-medium text-foreground">
              环节标题
            </label>
            <Input
              id="edit-issue-title"
              value={title}
              maxLength={300}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setTitle(event.target.value)
              }
              className="h-8 text-[13px]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-issue-domain" className="text-[12px] font-medium text-foreground">
                所属域
              </label>
              <Select value={domainKey} onValueChange={setDomainKey}>
                <SelectTrigger id="edit-issue-domain" size="sm" aria-label="所属域" className="h-8 w-full text-[12px]">
                  <SelectValue placeholder="选择域" />
                </SelectTrigger>
                <SelectContent>
                  {domains.map((domain: DomainInfo) => (
                    <SelectItem key={domain.key} value={domain.key}>
                      {domain.name}
                      {domain.highRisk ? '（高风险）' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-issue-predecessor" className="text-[12px] font-medium text-foreground">
                前置依赖
              </label>
              <Select value={predecessorId} onValueChange={setPredecessorId}>
                <SelectTrigger
                  id="edit-issue-predecessor"
                  size="sm"
                  aria-label="前置依赖"
                  className="h-8 w-full text-[12px]"
                >
                  <SelectValue placeholder="无前置" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_DEPENDENCY}>无前置</SelectItem>
                  {chainIssues.map((item: IssueInfo) => (
                    <SelectItem key={item.id} value={item.id}>
                      第 {item.seq} 环 · {item.title}
                      {item.id === issue.id ? '（当前环节）' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {cycleError ? (
            <p className="rounded-md border border-status-danger/40 bg-status-danger/5 px-2.5 py-2 text-[12px] text-status-danger">
              {cycleError}
            </p>
          ) : null}

          {domainChanged ? (
            <p className="rounded-md border border-border bg-background/60 px-2.5 py-2 text-[12px] text-muted-foreground">
              保存后凭证将按新域「{selectedDomain?.name ?? domainKey}」默认配置 + 本环节已配凭证重新合并。
              {isClosed ? ' 该环节已收口，状态保持不变，并标注本次域变更时间。' : ''}
            </p>
          ) : null}

          {chainQuery.isLoading ? (
            <p className="text-[12px] text-muted-foreground">正在加载同链环节以校验前置依赖…</p>
          ) : null}
          {chainQuery.isError ? (
            <ErrorBlock
              message={getErrorMessage(chainQuery.error, '加载同链环节失败')}
              onRetry={() => {
                void chainQuery.refetch();
              }}
            />
          ) : null}
          {errorText ? <ErrorBlock message={errorText} /> : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={editMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={editMutation.isPending || !title.trim() || cycleError !== ''}
            onClick={handleSubmit}
          >
            {editMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                保存中...
              </>
            ) : (
              '保存修改'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

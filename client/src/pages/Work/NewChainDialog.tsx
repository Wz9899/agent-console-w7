import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type {
  ChainDetailResponse,
  CreateChainRequest,
  CreateChainStage,
  CredentialRequirement,
  DomainInfo,
  ParseResponse,
  ParseStage,
} from '@shared/api.interface';
import {
  createChain,
  getErrorMessage,
  listDomains,
  parseRequest,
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
import { Textarea } from '@client/src/components/ui/textarea';
import { ErrorBlock } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { ChainExplainPanel } from './ChainExplainPanel';
import {
  MAX_STAGES,
  NO_DEPENDENCY,
  createEmptyStage,
  removeStageAt,
  validateStageDependencies,
  type StageDependencyIssue,
} from './chain-stage-utils';

const RULE_NOTICE = '规则版拆解，未接模型';

const makeRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

interface NewChainDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultExplainOpen?: boolean;
}

export const NewChainDialog: React.FC<NewChainDialogProps> = ({
  open,
  onOpenChange,
  defaultExplainOpen = false,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();

  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stages, setStages] = useState<ParseStage[]>([]);
  const [notice, setNotice] = useState('');
  const [parseError, setParseError] = useState('');
  const [createError, setCreateError] = useState('');
  const submittingRef = useRef(false);
  const requestIdRef = useRef('');

  useEffect(() => {
    if (!open) return;
    setText('');
    setTitle('');
    setDescription('');
    setStages([]);
    setNotice('');
    setParseError('');
    setCreateError('');
    submittingRef.current = false;
    requestIdRef.current = makeRequestId();
  }, [open]);

  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });
  const domains: DomainInfo[] = useMemo<DomainInfo[]>(
    () => (domainsQuery.data ?? []).filter((domain: DomainInfo) => domain.isActive),
    [domainsQuery.data],
  );
  const domainByKey = useMemo<Map<string, DomainInfo>>(() => {
    const map = new Map<string, DomainInfo>();
    domains.forEach((domain: DomainInfo) => map.set(domain.key, domain));
    return map;
  }, [domains]);

  const dependencyIssues: StageDependencyIssue[] = useMemo(
    () => validateStageDependencies(stages),
    [stages],
  );
  const dependencyIssueByIndex: Map<number, string> = useMemo(() => {
    const map = new Map<number, string>();
    dependencyIssues.forEach((issue: StageDependencyIssue) => map.set(issue.index, issue.message));
    return map;
  }, [dependencyIssues]);

  const parseMutation = useMutation({
    mutationFn: (value: string) => parseRequest(value),
    retry: false,
    onSuccess: (response: ParseResponse) => {
      setStages(response.stages.map((stage: ParseStage) => ({ ...stage })));
      setNotice(response.notice ?? '');
      setParseError('');
      setCreateError('');
      setTitle((prev: string) => (prev.trim() ? prev : response.stages[0]?.title ?? ''));
    },
    onError: (error: unknown) => {
      setParseError(getErrorMessage(error, '拆解失败，请调整描述后重试'));
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateChainRequest) => createChain(payload),
    retry: false,
    onSuccess: (detail: ChainDetailResponse) => {
      submittingRef.current = false;
      const chain = detail.chain;
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chains'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(`已创建任务链 ${chain.code}，共 ${chain.issues.length} 个环节`);
      onOpenChange(false);
      navigate(`/chains/${chain.id}`);
    },
    onError: (error: unknown) => {
      submittingRef.current = false;
      setCreateError(getErrorMessage(error, '建链失败，请稍后重试'));
    },
  });

  const updateStage = (index: number, patch: Partial<ParseStage>): void => {
    setStages((prev: ParseStage[]) =>
      prev.map((stage: ParseStage, i: number) => (i === index ? { ...stage, ...patch } : stage)),
    );
  };

  const handleStageDomainChange = (index: number, domainKey: string): void => {
    const domain = domainByKey.get(domainKey);
    updateStage(index, {
      domainKey,
      requiresApproval: domain ? domain.highRisk : false,
      credentialsRequired: domain ? domain.credentials : [],
    });
  };

  const handleStageDependencyChange = (index: number, value: string): void => {
    updateStage(index, {
      dependsOnIndex: value === NO_DEPENDENCY ? null : Number(value),
    });
  };

  const handleAddStage = (): void => {
    setStages((prev: ParseStage[]) => {
      if (prev.length >= MAX_STAGES) return prev;
      return [
        ...prev,
        createEmptyStage(
          domainByKey,
          prev.length > 0 ? prev.length - 1 : null,
          `新环节 ${prev.length + 1}`,
        ),
      ];
    });
    setCreateError('');
  };

  const handleRemoveStage = (index: number): void => {
    setStages((prev: ParseStage[]) => removeStageAt(prev, index));
    setCreateError('');
  };

  const handleParse = (): void => {
    const content = text.trim();
    if (!content) {
      setParseError('请输入一句话诉求');
      return;
    }
    setParseError('');
    setCreateError('');
    parseMutation.mutate(content);
  };

  const handleSubmit = (): void => {
    if (submittingRef.current || createMutation.isPending) return;
    if (!guardWrite()) return;
    if (!title.trim()) {
      setCreateError('请填写诉求标题');
      return;
    }
    if (stages.length === 0) {
      setCreateError('请先拆解出环节');
      return;
    }
    if (dependencyIssues.length > 0) {
      const first: StageDependencyIssue = dependencyIssues[0];
      setCreateError(`第 ${first.index + 1} 环：${first.message}`);
      return;
    }
    const payloadStages: CreateChainStage[] = stages.map((stage: ParseStage) => ({
      title: stage.title.trim() || domainByKey.get(stage.domainKey)?.name || stage.domainKey,
      description: stage.description,
      domainKey: stage.domainKey,
      dependsOnIndex: stage.dependsOnIndex,
    }));
    setCreateError('');
    submittingRef.current = true;
    createMutation.mutate({
      title: title.trim(),
      description: description.trim(),
      stages: payloadStages,
      source: 'manual',
      clientRequestId: requestIdRef.current || makeRequestId(),
    });
  };

  const noticeText = notice
    ? notice.includes(RULE_NOTICE)
      ? notice
      : `${RULE_NOTICE}：${notice}`
    : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="kanban-scroll max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">新建诉求</DialogTitle>
          <DialogDescription>
            用一句话描述要完成的事，按规则拆解为有依赖的环节，确认后建链。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="new-chain-text" className="text-[12px] font-medium text-foreground">
              一句话诉求
            </label>
            <Textarea
              id="new-chain-text"
              value={text}
              onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                setText(event.target.value)
              }
              placeholder="例如：给订单页加导出功能，前端出页面，后端补接口，测试验收后上线"
              className="min-h-20 text-[13px]"
              maxLength={1000}
              aria-invalid={parseError ? true : undefined}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                最多 1000 字，按各域关键词与标点切分
              </span>
              <Button
                size="sm"
                className="gap-1.5"
                disabled={parseMutation.isPending || !text.trim()}
                onClick={handleParse}
              >
                {parseMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {parseMutation.isPending ? '拆解中...' : '规则拆解'}
              </Button>
            </div>
          </div>

          {parseError ? <ErrorBlock message={parseError} /> : null}

          <ChainExplainPanel domains={domains} defaultOpen={defaultExplainOpen} />

          {stages.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-[12px] text-foreground">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warning" />
                <span className="break-words">{noticeText}</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="new-chain-title"
                    className="text-[12px] font-medium text-foreground"
                  >
                    诉求标题
                  </label>
                  <Input
                    id="new-chain-title"
                    value={title}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      setTitle(event.target.value)
                    }
                    placeholder="任务链标题"
                    maxLength={300}
                    className="h-8 text-[13px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="new-chain-desc"
                    className="text-[12px] font-medium text-foreground"
                  >
                    补充说明（可选）
                  </label>
                  <Input
                    id="new-chain-desc"
                    value={description}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      setDescription(event.target.value)
                    }
                    placeholder="补充背景或验收要点"
                    maxLength={2000}
                    className="h-8 text-[13px]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-medium text-foreground">
                    拆解环节（<span className="tnum">{stages.length}</span> 环，可调整标题、域与前置，支持增删环节）
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-[12px]"
                    disabled={stages.length >= MAX_STAGES}
                    onClick={handleAddStage}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加环节
                  </Button>
                </div>

                {stages.map((stage: ParseStage, index: number) => {
                  const domain = domainByKey.get(stage.domainKey);
                  const needsApproval = stage.requiresApproval || !!domain?.highRisk;
                  const depValue =
                    typeof stage.dependsOnIndex === 'number'
                      ? String(stage.dependsOnIndex)
                      : NO_DEPENDENCY;
                  const dependencyIssue: string | undefined = dependencyIssueByIndex.get(index);
                  return (
                    <div
                      key={index}
                      className="rounded-md border border-border bg-card p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[12px] font-medium text-foreground">
                          <span className="tnum inline-flex h-5 w-5 items-center justify-center rounded-full border border-border bg-muted text-[11px]">
                            {index + 1}
                          </span>
                          第 {index + 1} 环
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          {needsApproval ? (
                            <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-1.5 py-0.5 text-[11px] text-status-warning">
                              需审批
                            </span>
                          ) : null}
                          {stage.credentialsRequired.length > 0 ? (
                            <span className="inline-flex items-center rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                              凭证 <span className="tnum">{stage.credentialsRequired.length}</span> 项
                            </span>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            disabled={stages.length <= 1}
                            aria-label={`删除第 ${index + 1} 环`}
                            title={stages.length <= 1 ? '至少保留 1 环' : '删除环节'}
                            onClick={() => handleRemoveStage(index)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </span>
                      </div>

                      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_160px_160px]">
                        <div className="space-y-1">
                          <label
                            htmlFor={`stage-title-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            环节标题
                          </label>
                          <Input
                            id={`stage-title-${index}`}
                            value={stage.title}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                              updateStage(index, { title: event.target.value })
                            }
                            maxLength={300}
                            className="h-8 text-[13px]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`stage-domain-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            域
                          </label>
                          <Select
                            value={stage.domainKey}
                            onValueChange={(value: string) =>
                              handleStageDomainChange(index, value)
                            }
                          >
                            <SelectTrigger
                              id={`stage-domain-${index}`}
                              size="sm"
                              aria-label={`第 ${index + 1} 环的域`}
                              className="h-8 w-full text-[12px]"
                            >
                              <SelectValue placeholder="选择域" />
                            </SelectTrigger>
                            <SelectContent>
                              {domains.map((item: DomainInfo) => (
                                <SelectItem key={item.key} value={item.key}>
                                  {item.name}
                                  {item.highRisk ? '（高风险）' : ''}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`stage-dep-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            前置环节
                          </label>
                          <Select
                            value={depValue}
                            onValueChange={(value: string) =>
                              handleStageDependencyChange(index, value)
                            }
                          >
                            <SelectTrigger
                              id={`stage-dep-${index}`}
                              size="sm"
                              aria-label={`第 ${index + 1} 环的前置环节`}
                              className="h-8 w-full text-[12px]"
                            >
                              <SelectValue placeholder="无前置" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_DEPENDENCY}>无前置</SelectItem>
                              {stages
                                .filter((_item: ParseStage, j: number) => j !== index)
                                .map((item: ParseStage) => {
                                  const j: number = stages.indexOf(item);
                                  return (
                                    <SelectItem key={j} value={String(j)}>
                                      第 {j + 1} 环 · {item.title || '未命名环节'}
                                    </SelectItem>
                                  );
                                })}
                            </SelectContent>
                          </Select>
                          {dependencyIssue ? (
                            <p className="text-[11px] text-status-danger">{dependencyIssue}</p>
                          ) : null}
                        </div>
                      </div>

                      {stage.description ? (
                        <p className="mt-2 break-words text-[12px] text-muted-foreground">
                          {stage.description}
                        </p>
                      ) : null}

                      {stage.credentialsRequired.length > 0 ? (
                        <ul className="mt-1.5 flex flex-wrap gap-1.5">
                          {stage.credentialsRequired.map(
                            (credential: CredentialRequirement) => (
                              <li
                                key={credential.key}
                                title={credential.hint || credential.name}
                                className="inline-flex items-center gap-1 rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                              >
                                {credential.name}
                              </li>
                            ),
                          )}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
                {stages.length >= MAX_STAGES ? (
                  <p className="text-[11px] text-muted-foreground">最多支持 {MAX_STAGES} 个环节。</p>
                ) : null}
              </div>

              {createError ? <ErrorBlock message={createError} /> : null}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            disabled={createMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            size="sm"
            disabled={
              stages.length === 0 ||
              createMutation.isPending ||
              !title.trim() ||
              dependencyIssues.length > 0
            }
            onClick={handleSubmit}
          >
            {createMutation.isPending ? '建链中...' : '确认建链'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

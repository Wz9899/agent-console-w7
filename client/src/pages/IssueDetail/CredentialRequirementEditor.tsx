import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CREDENTIAL_SOURCE_LABELS,
  type CredentialRequirement,
  type CredentialSource,
  type DomainInfo,
  type IssueDetailResponse,
  type IssueInfo,
} from '@shared/api.interface';
import { credentialRequirementsEqual } from '@shared/credential-guide';
import {
  getErrorMessage,
  updateIssueCredentialRequirements,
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
import { Textarea } from '@client/src/components/ui/textarea';
import { ErrorBlock } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';

interface RequirementDraft {
  key: string;
  name: string;
  hint: string;
  source: CredentialSource;
  requiredItemsText: string;
  acceptance: string;
  badExample: string;
}

interface CredentialRequirementEditorProps {
  issue: IssueInfo;
  domain: DomainInfo | undefined;
  canEdit: boolean;
}

const toDraft = (requirement: CredentialRequirement): RequirementDraft => ({
  key: requirement.key,
  name: requirement.name,
  hint: requirement.hint ?? '',
  source: requirement.source ?? 'manual',
  requiredItemsText: (requirement.requiredItems ?? []).join('\n'),
  acceptance: requirement.acceptance ?? '',
  badExample: requirement.badExample ?? '',
});

const fromDraft = (draft: RequirementDraft): CredentialRequirement => ({
  key: draft.key.trim(),
  name: draft.name.trim(),
  hint: draft.hint.trim(),
  source: draft.source,
  requiredItems: draft.requiredItemsText
    .split(/\r?\n|[,，]/)
    .map((item: string) => item.trim())
    .filter((item: string) => item.length > 0),
  acceptance: draft.acceptance.trim(),
  badExample: draft.badExample.trim(),
});

const requirementBadge = (
  draft: RequirementDraft,
  domainDefaults: CredentialRequirement[],
): { label: string; tone: string } => {
  const requirement = fromDraft(draft);
  const base = domainDefaults.find(
    (item: CredentialRequirement) => item.key === requirement.key,
  );
  if (!base) {
    return {
      label: '环节自定义',
      tone: 'border-primary/40 bg-primary/10 text-primary',
    };
  }
  if (credentialRequirementsEqual(base, requirement)) {
    return {
      label: '继承域默认',
      tone: 'border-border bg-secondary text-secondary-foreground',
    };
  }
  return {
    label: '覆盖域默认',
    tone: 'border-status-warning/40 bg-status-warning/10 text-status-warning',
  };
};

export const CredentialRequirementEditor: React.FC<CredentialRequirementEditorProps> = ({
  issue,
  domain,
  canEdit,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<RequirementDraft[]>([]);
  const [errorText, setErrorText] = useState('');

  const domainDefaults: CredentialRequirement[] = useMemo(
    () => domain?.credentials ?? [],
    [domain],
  );

  useEffect(() => {
    if (!open) return;
    setDrafts(issue.credentialsRequired.map(toDraft));
    setErrorText('');
  }, [open, issue.credentialsRequired]);

  const saveMutation = useMutation({
    mutationFn: (requirements: CredentialRequirement[]) =>
      updateIssueCredentialRequirements(issue.id, { requirements }),
    retry: false,
    onSuccess: (detail: IssueDetailResponse) => {
      queryClient.setQueryData(['issue', issue.id], detail);
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('环节凭证要求已保存');
      setOpen(false);
    },
    onError: (error: unknown) => {
      setErrorText(getErrorMessage(error, '保存环节凭证要求失败'));
    },
  });

  if (!canEdit) return null;

  const updateDraft = (index: number, patch: Partial<RequirementDraft>): void => {
    setDrafts((prev: RequirementDraft[]) =>
      prev.map((draft: RequirementDraft, draftIndex: number) =>
        draftIndex === index ? { ...draft, ...patch } : draft,
      ),
    );
  };

  const addDraft = (): void => {
    setDrafts((prev: RequirementDraft[]) => [
      ...prev,
      {
        key: '',
        name: '',
        hint: '',
        source: 'manual',
        requiredItemsText: '',
        acceptance: '',
        badExample: '',
      },
    ]);
  };

  const removeCustom = (index: number): void => {
    setDrafts((prev: RequirementDraft[]) =>
      prev.filter((_draft: RequirementDraft, draftIndex: number) => draftIndex !== index),
    );
  };

  const restoreDefault = (index: number, base: CredentialRequirement): void => {
    setDrafts((prev: RequirementDraft[]) =>
      prev.map((draft: RequirementDraft, draftIndex: number) =>
        draftIndex === index ? toDraft(base) : draft,
      ),
    );
  };

  const handleSave = (): void => {
    if (saveMutation.isPending) return;
    if (!guardWrite()) return;
    const requirements = drafts.map(fromDraft);
    if (requirements.length > 30) {
      setErrorText('环节凭证要求不能超过 30 项');
      return;
    }
    const keys = new Set<string>();
    for (const requirement of requirements) {
      if (!/^[a-z][a-z0-9_]{1,63}$/.test(requirement.key)) {
        setErrorText(
          `凭证 key「${requirement.key}」需为 2-64 位小写字母、数字或下划线，且以字母开头`,
        );
        return;
      }
      if (!requirement.name) {
        setErrorText(`凭证「${requirement.key}」名称不能为空`);
        return;
      }
      if (keys.has(requirement.key)) {
        setErrorText(`凭证 key 重复：${requirement.key}`);
        return;
      }
      keys.add(requirement.key);
    }
    setErrorText('');
    saveMutation.mutate(requirements);
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" />
        编辑凭证要求
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="kanban-scroll max-h-[92vh] w-[96vw] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">编辑环节凭证要求</DialogTitle>
            <DialogDescription>
              域级配置作为默认继承；环节级可追加或覆盖凭证要求，保存后凭证门禁按合并结果判定。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="rounded-md border border-border bg-background/60 px-3 py-2 text-[12px] text-muted-foreground">
              当前域「{domain?.name ?? issue.domainKey}」默认凭证 {domainDefaults.length} 项；
              已配置环节要求 {drafts.length} 项。修改域默认项即视为环节级覆盖，删除自定义项可恢复继承。
            </div>

            {drafts.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-4 text-[13px] text-muted-foreground">
                当前没有凭证要求，点击下方按钮添加环节级凭证。
              </p>
            ) : (
              <div className="space-y-3">
                {drafts.map((draft: RequirementDraft, index: number) => {
                  const base = domainDefaults.find(
                    (item: CredentialRequirement) => item.key === draft.key.trim(),
                  );
                  const badge = requirementBadge(draft, domainDefaults);
                  const isInherited = badge.label === '继承域默认';
                  return (
                    <div
                      key={`${index}-${draft.key}`}
                      className="space-y-2 rounded-md border border-border bg-card p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[12px] font-medium text-foreground">
                            第 {index + 1} 项凭证
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.tone}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        {base ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={isInherited}
                            onClick={() => restoreDefault(index, base)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            恢复继承
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label={`删除第 ${index + 1} 项自定义凭证`}
                            onClick={() => removeCustom(index)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>

                      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_170px]">
                        <div className="space-y-1">
                          <label
                            htmlFor={`cred-name-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            凭证名
                          </label>
                          <Input
                            id={`cred-name-${index}`}
                            value={draft.name}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                              updateDraft(index, { name: event.target.value })
                            }
                            placeholder="例如 需求确认单"
                            className="h-8 text-[12px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor={`cred-key-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            凭证 key
                          </label>
                          <Input
                            id={`cred-key-${index}`}
                            value={draft.key}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                              updateDraft(index, { key: event.target.value })
                            }
                            placeholder="例如 requirement_confirm"
                            className="h-8 font-mono text-[12px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-[11px] text-muted-foreground">来源</span>
                          <div className="flex h-8 items-center whitespace-nowrap rounded-md border border-border bg-background/60 px-2 text-[12px] text-foreground">
                            {CREDENTIAL_SOURCE_LABELS[draft.source]}
                            {draft.source !== 'manual' ? '（待接入）' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`cred-items-${index}`}
                          className="text-[11px] text-muted-foreground"
                        >
                          必填项清单（每行一项）
                        </label>
                        <Textarea
                          id={`cred-items-${index}`}
                          value={draft.requiredItemsText}
                          onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                            updateDraft(index, { requiredItemsText: event.target.value })
                          }
                          placeholder={
                            base
                              ? '可选：追加/覆盖必填项清单，每行一项'
                              : '每行一项，例如：呈现形式\n时长\n场地与屏幕条件\n截止时间'
                          }
                          className="min-h-16 text-[12px]"
                        />
                      </div>

                      <div className="grid gap-2 md:grid-cols-2">
                        <div className="space-y-1">
                          <label
                            htmlFor={`cred-acceptance-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            合格标准
                          </label>
                          <Textarea
                            id={`cred-acceptance-${index}`}
                            value={draft.acceptance}
                            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                              updateDraft(index, { acceptance: event.target.value })
                            }
                            placeholder={
                              base
                                ? '可选：覆盖域级合格标准'
                                : '写明必须包含哪些要素、数量和验收口径'
                            }
                            className="min-h-14 text-[12px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor={`cred-bad-${index}`}
                            className="text-[11px] text-muted-foreground"
                          >
                            反面例子
                          </label>
                          <Textarea
                            id={`cred-bad-${index}`}
                            value={draft.badExample}
                            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                              updateDraft(index, { badExample: event.target.value })
                            }
                            placeholder={
                              base
                                ? '可选：覆盖域级反面例子'
                                : '写明不合格或会被退回的填写示例'
                            }
                            className="min-h-14 text-[12px]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={addDraft}
            >
              <Plus className="h-3.5 w-3.5" />
              添加环节凭证
            </Button>

            {errorText ? <ErrorBlock message={errorText} /> : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => setOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={handleSave}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  保存中...
                </>
              ) : (
                '保存要求'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CircleCheck, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CREDENTIAL_SOURCE_LABELS,
  ISSUE_STATUS_LABELS,
  type CredentialRequirement,
  type CredentialSource,
  type CredentialValue,
  type IssueInfo,
  type SubmitResult,
} from '@shared/api.interface';
import { getCredentialGuide, isCredentialSatisfied } from '@shared/credential-guide';
import { getErrorMessage, submitIssue } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Badge } from '@client/src/components/ui/badge';
import { fmtDateTime } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { Panel } from './Panel';
import { CredentialGuideBlock } from './CredentialGuideBlock';

export interface CredentialSubmitPanelProps {
  issue: IssueInfo;
  canSubmitRole: boolean;
}

interface CredentialDraft {
  value?: string;
  link?: string;
}

interface SubmitFormProps {
  issue: IssueInfo;
}

const CredentialSubmitForm: React.FC<SubmitFormProps> = ({ issue }) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [drafts, setDrafts] = useState<Record<string, CredentialDraft>>({});
  const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);

  const getSubmitted = (key: string): CredentialValue | undefined =>
    issue.credentials.find((item: CredentialValue) => item.key === key);

  const getValue = (key: string): string => {
    const draft: CredentialDraft | undefined = drafts[key];
    if (draft && draft.value !== undefined) return draft.value;
    return getSubmitted(key)?.value ?? '';
  };

  const getLink = (key: string): string => {
    const draft: CredentialDraft | undefined = drafts[key];
    if (draft && draft.link !== undefined) return draft.link;
    return getSubmitted(key)?.link ?? '';
  };

  const updateDraft = (key: string, patch: CredentialDraft): void => {
    setDrafts((prev: Record<string, CredentialDraft>) => {
      const current: CredentialDraft = prev[key] ?? {};
      return { ...prev, [key]: { ...current, ...patch } };
    });
  };

  const submitMutation = useMutation({
    mutationFn: (credentials: Array<{ key: string; value?: string; link?: string }>) =>
      submitIssue(issue.id, credentials),
    retry: false,
    onSuccess: (result: SubmitResult) => {
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      setSubmitResult(result);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '提交凭证失败'));
    },
  });

  const handleSubmit = (): void => {
    if (submitMutation.isPending) return;
    if (!guardWrite()) return;
    const credentials = issue.credentialsRequired.map((req: CredentialRequirement) => ({
      key: req.key,
      value: getValue(req.key).trim(),
      link: getLink(req.key).trim(),
    }));
    setSubmitResult(null);
    submitMutation.mutate(credentials);
  };

  return (
    <div className="space-y-3">
      {issue.requiresApproval ? (
        <p className="rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-2 text-[12px] text-status-warning">
          该环节需两级审批：凭证齐全后进入组长级审批，通过后再由管理员级审批；缺少任一必需凭证会被自动退回。
        </p>
      ) : (
        <p className="text-[12px] text-muted-foreground">
          凭证齐全后直接收口；缺少任一必需凭证会被自动退回并列出缺失项。
        </p>
      )}

      {issue.credentialsRequired.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">本环节无需凭证，点击下方按钮即可提交收口。</p>
      ) : (
        <div className="space-y-2">
          {issue.credentialsRequired.map((req: CredentialRequirement) => {
            const source: CredentialSource = req.source ?? 'manual';
            const submitted: CredentialValue | undefined = getSubmitted(req.key);
            const filled: boolean =
              submitted !== undefined &&
              isCredentialSatisfied(req, submitted.value, submitted.link);
            const guide = getCredentialGuide(req);
            const currentValue: string = getValue(req.key).trim();
            return (
              <div key={req.key} className="rounded-md border border-border bg-background/50 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-medium text-foreground">{req.name}</span>
                    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {req.key}
                    </code>
                    <Badge variant="outline" className="rounded-full text-[11px] font-normal">
                      {CREDENTIAL_SOURCE_LABELS[source]}
                    </Badge>
                    {source === 'manual' ? null : (
                      <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
                        待接入
                      </span>
                    )}
                  </div>
                  <span
                    className={
                      filled
                        ? 'shrink-0 text-[11px] font-medium text-status-success'
                        : 'shrink-0 text-[11px] font-medium text-status-danger'
                    }
                  >
                    {filled ? '已提交' : '缺失'}
                  </span>
                </div>
                {req.hint ? (
                  <p className="mt-1 break-words text-[12px] text-muted-foreground">{req.hint}</p>
                ) : null}
                {source !== 'manual' ? (
                  <p className="mt-1 text-[11px] text-status-warning">
                    该来源未接通（待接入），当前可按人工填写规范提交。
                  </p>
                ) : null}
                <div className="mt-2">
                  <CredentialGuideBlock
                    req={req}
                    value={currentValue}
                    showLiveStatus={currentValue !== ''}
                  />
                </div>
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`cred-${req.key}-value`}
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      凭证值
                    </label>
                    <Input
                      id={`cred-${req.key}-value`}
                      value={getValue(req.key)}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateDraft(req.key, { value: event.target.value })
                      }
                      placeholder={guide.placeholder}
                      aria-label={`${req.name} 凭证值`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`cred-${req.key}-link`}
                      className="mb-1 block text-[11px] text-muted-foreground"
                    >
                      凭证链接（可选）
                    </label>
                    <Input
                      id={`cred-${req.key}-link`}
                      value={getLink(req.key)}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateDraft(req.key, { link: event.target.value })
                      }
                      placeholder="https://"
                      aria-label={`${req.name} 凭证链接`}
                    />
                  </div>
                </div>
                {submitted ? (
                  <p className="tnum mt-1 text-[11px] text-muted-foreground">
                    上次提交：{submitted.submittedBy || '—'} · {fmtDateTime(submitted.submittedAt)}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {submitResult && !submitResult.ok ? (
        <div className="rounded-md border border-status-danger/40 bg-status-danger/5 p-2.5 text-[13px] text-status-danger">
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1 break-words">
              <p className="font-medium">{submitResult.message}</p>
              {submitResult.missing && submitResult.missing.length > 0 ? (
                <div className="mt-1">
                  <p className="text-[12px] font-medium">缺失项：</p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[12px]">
                    {submitResult.missing.map((name: string) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="mt-1 text-[12px]">
                已自动退回：请补齐上述凭证后再次提交
                {issue.requiresApproval ? '，凭证齐全后将进入待审批队列' : '，凭证齐全后直接收口'}。
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {submitResult && submitResult.ok ? (
        <div className="flex items-start gap-1.5 rounded-md border border-status-success/40 bg-status-success/5 p-2.5 text-[13px] text-status-success">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{submitResult.message}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleSubmit} disabled={submitMutation.isPending}>
          {submitMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              提交中...
            </>
          ) : (
            '提交凭证'
          )}
        </Button>
        <span className="text-[11px] text-muted-foreground">
          提交前会自动校验全部必需凭证
        </span>
      </div>
    </div>
  );
};

export const CredentialSubmitPanel: React.FC<CredentialSubmitPanelProps> = ({
  issue,
  canSubmitRole,
}) => {
  const statusAllows: boolean =
    issue.status === 'in_progress' || issue.status === 'rejected' || issue.status === 'rework';
  const hasAssignee: boolean = issue.assigneeType !== '';

  let blockedText: string = '';
  if (!hasAssignee) blockedText = '环节尚未指派承接方，暂不可提交凭证。';
  else if (!statusAllows) {
    blockedText = `当前状态「${ISSUE_STATUS_LABELS[issue.status]}」不可提交凭证。`;
  } else if (!canSubmitRole) {
    blockedText = '仅承接人、拍板人或管理员可提交凭证（智能体承接的环节由组长或管理员代为提交）。';
  }

  return (
    <Panel title="提交凭证" icon={<FileText className="h-4 w-4" />}>
      {blockedText !== '' ? (
        <p className="text-[13px] text-muted-foreground">{blockedText}</p>
      ) : (
        <CredentialSubmitForm issue={issue} />
      )}
    </Panel>
  );
};

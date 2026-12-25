import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  Pencil,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  AGENT_STATUS_LABELS,
  type AdmissionDimension,
  type AgentDetailResponse,
  type AgentStatus,
  type AgentUpsertRequest,
  type DomainInfo,
  type IssueInfo,
  type SkillInfo,
} from '@shared/api.interface';
import {
  getAgentDetail,
  getErrorMessage,
  getMe,
  listDomains,
  updateAgent,
  updateAgentStatus,
} from '@/api/console';
import {
  AgentStatusBadge,
  CodePlate,
  DomainChip,
  EmptyState,
  ErrorBlock,
  InitialsAvatar,
  PageHeader,
  StatusBadge,
} from '@/components/console/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { useRolePreview } from '@client/src/components/console/role-preview';

interface NumberParseResult {
  ok: boolean;
  value: number | null;
}

function parseNullableInt(text: string): NumberParseResult {
  const t: string = text.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false, value: null };
  return { ok: true, value: Number(t) };
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

const DetailSkeleton: React.FC = () => (
  <div className="space-y-4">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-56 w-full" />
    <div className="grid gap-4 lg:grid-cols-2">
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  </div>
);

const InfoField: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className="min-w-0">
    <p className="text-[11px] text-muted-foreground">{label}</p>
    <div className="mt-0.5 break-words text-[13px] text-foreground">{children}</div>
  </div>
);

import { AgentProfileSection } from './AgentProfileSection';

const AgentDetailPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const params = useParams<{ id: string }>();
  const agentId: string = params.id ?? '';
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState('');
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [entryCmd, setEntryCmd] = useState('');
  const [assertions, setAssertions] = useState('');
  const [runs, setRuns] = useState('');
  const [nodes, setNodes] = useState('');
  const [maintainer, setMaintainer] = useState('');
  const [hardGate, setHardGate] = useState('');
  const [summary, setSummary] = useState('');
  const [formError, setFormError] = useState('');
  const [statusError, setStatusError] = useState('');

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const agentQuery = useQuery({
    queryKey: ['agent', agentId],
    queryFn: () => getAgentDetail(agentId),
    enabled: agentId !== '',
  });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });

  const updateMutation = useMutation({
    mutationFn: (body: AgentUpsertRequest) => updateAgent(agentId, body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setEditOpen(false);
      setFormError('');
      toast.success('智能体已更新');
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '保存失败');
      setFormError(message);
      toast.error(message);
    },
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: AgentStatus) => updateAgentStatus(agentId, nextStatus),
    retry: false,
    onSuccess: (data: AgentDetailResponse) => {
      void queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setStatusError('');
      toast.success(`状态已更新为「${AGENT_STATUS_LABELS[data.agent.status]}」`);
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '状态切换失败');
      setStatusError(message);
      toast.error(message);
    },
  });

  const canManageAgents: boolean =
    (effectivePermissions ?? meQuery.data?.permissions)?.canManageAgents === true;
  const domains: DomainInfo[] = domainsQuery.data ?? [];

  if (agentQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (agentQuery.isError || !agentQuery.data) {
    return (
      <div className="space-y-4">
        <PageHeader title="智能体详情" />
        <ErrorBlock
          message={getErrorMessage(agentQuery.error, '加载智能体失败')}
          onRetry={() => {
            void agentQuery.refetch();
          }}
        />
      </div>
    );
  }

  const detail: AgentDetailResponse = agentQuery.data;
  const agent = detail.agent;
  const threshold: number = detail.threshold;
  const scorePassed: boolean =
    agent.admissionScore !== null && agent.admissionScore >= threshold;

  const domainName = (key: string): string =>
    domains.find((d: DomainInfo) => d.key === key)?.name ?? key;

  const openEditDialog = (): void => {
    setName(agent.name);
    setSelectedDomains([...agent.domains]);
    setTagsText(agent.tags.join(', '));
    setRepoUrl(agent.repoUrl);
    setEntryCmd(agent.entryCmd);
    setAssertions(agent.assertions === null ? '' : String(agent.assertions));
    setRuns(agent.runs === null ? '' : String(agent.runs));
    setNodes(agent.nodes === null ? '' : String(agent.nodes));
    setMaintainer(agent.maintainer);
    setHardGate(agent.hardGate ?? '');
    setSummary(agent.summary);
    setFormError('');
    setEditOpen(true);
  };

  const toggleDomain = (key: string, checked: boolean): void => {
    setSelectedDomains((prev: string[]) => {
      if (checked) {
        return prev.includes(key) ? prev : [...prev, key];
      }
      return prev.filter((k: string) => k !== key);
    });
  };

  const handleStatus = (nextStatus: AgentStatus): void => {
    setStatusError('');
    statusMutation.mutate(nextStatus);
  };

  const handleSubmit = (): void => {
    setFormError('');
    if (name.trim() === '') {
      setFormError('智能体名称不能为空');
      return;
    }
    if (selectedDomains.length === 0) {
      setFormError('至少绑定一个有效域');
      return;
    }
    const assertionsResult: NumberParseResult = parseNullableInt(assertions);
    if (!assertionsResult.ok) {
      setFormError('断言数需为非负整数');
      return;
    }
    const runsResult: NumberParseResult = parseNullableInt(runs);
    if (!runsResult.ok) {
      setFormError('跑批数需为非负整数');
      return;
    }
    const nodesResult: NumberParseResult = parseNullableInt(nodes);
    if (!nodesResult.ok) {
      setFormError('节点数需为非负整数');
      return;
    }
    const body: AgentUpsertRequest = {
      name: name.trim(),
      domains: selectedDomains,
      tags: tagsText
        .split(/[,，]/)
        .map((t: string) => t.trim())
        .filter((t: string) => t !== ''),
      repoUrl: repoUrl.trim(),
      entryCmd: entryCmd.trim(),
      assertions: assertionsResult.value,
      runs: runsResult.value,
      nodes: nodesResult.value,
      maintainer: maintainer.trim(),
      admissionScore: null,
      hardGate: hardGate.trim(),
      summary: summary.trim(),
    };
    updateMutation.mutate(body);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/agents">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            返回能力目录
          </Link>
        </Button>
      </div>

      <PageHeader
        title={agent.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <AgentStatusBadge status={agent.status} />
            <span className="break-words">{agent.summary || '暂无摘要'}</span>
          </span>
        }
        actions={
          canManageAgents ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleStatus('listed')}
                disabled={statusMutation.isPending || agent.status === 'listed'}
              >
                <ArrowUpCircle className="h-4 w-4" aria-hidden />
                上架
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleStatus('unlisted')}
                disabled={statusMutation.isPending || agent.status === 'unlisted'}
              >
                <ArrowDownCircle className="h-4 w-4" aria-hidden />
                下架
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handleStatus('blocked')}
                disabled={statusMutation.isPending || agent.status === 'blocked'}
              >
                <ShieldAlert className="h-4 w-4" aria-hidden />
                标记硬闸
              </Button>
              <Button variant="outline" size="sm" onClick={openEditDialog}>
                <Pencil className="h-4 w-4" aria-hidden />
                编辑
              </Button>
            </div>
          ) : null
        }
      />

      {statusError ? <ErrorBlock message={statusError} /> : null}

      <section className="rounded-md border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-start gap-3">
          <InitialsAvatar name={agent.name} kind="agent" size="lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-foreground">{agent.name}</h2>
              <AgentStatusBadge status={agent.status} />
            </div>
            <div className="flex flex-wrap gap-1">
              {agent.domains.length > 0 ? (
                agent.domains.map((key: string) => (
                  <DomainChip
                    key={key}
                    name={domainName(key)}
                    highRisk={
                      domains.find((d: DomainInfo) => d.key === key)?.highRisk ?? false
                    }
                  />
                ))
              ) : (
                <span className="text-[11px] text-muted-foreground">未绑定域</span>
              )}
            </div>
            {agent.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {agent.tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <InfoField label="摘要">
            <span className="break-words">{agent.summary || '—'}</span>
          </InfoField>
          <InfoField label="仓库地址">
            {agent.repoUrl ? (
              isHttpUrl(agent.repoUrl) ? (
                <UniversalLink
                  to={agent.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all text-status-info underline"
                >
                  {agent.repoUrl}
                </UniversalLink>
              ) : (
                <span className="break-all">{agent.repoUrl}</span>
              )
            ) : (
              '—'
            )}
          </InfoField>
          <InfoField label="入口命令">
            <span className="tnum break-all">{agent.entryCmd || '—'}</span>
          </InfoField>
          <InfoField label="断言数">
            <span className="tnum">{agent.assertions === null ? '—' : agent.assertions}</span>
          </InfoField>
          <InfoField label="运行数">
            <span className="tnum">{agent.runs === null ? '—' : agent.runs}</span>
          </InfoField>
          <InfoField label="节点数">
            <span className="tnum">{agent.nodes === null ? '—' : agent.nodes}</span>
          </InfoField>
          <InfoField label="维护人">
            <span>{agent.maintainer || '—'}</span>
          </InfoField>
          <InfoField label="硬闸">
            <span className={agent.hardGate ? 'text-status-danger' : ''}>
              {agent.hardGate || '无硬闸'}
            </span>
          </InfoField>
          <InfoField label="准入分 / 阈值">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="tnum">
                {agent.admissionScore === null ? '—' : agent.admissionScore} / {threshold}
              </span>
              <span
                className={
                  agent.admissionScore === null
                    ? 'inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground'
                    : scorePassed
                      ? 'inline-flex items-center rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 text-[11px] text-status-success'
                      : 'inline-flex items-center rounded-full border border-status-danger/40 bg-status-danger/10 px-2 py-0.5 text-[11px] text-status-danger'
                }
              >
                {agent.admissionScore === null
                  ? '暂无准入分'
                  : scorePassed
                    ? '达标'
                    : '未达阈值'}
              </span>
            </span>
          </InfoField>
        </div>
      </section>

      {detail.onboarding ? (
        <section className="rounded-md border border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-foreground">接入记录</h2>
            <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-foreground">
              {detail.onboarding.verdict}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <InfoField label="作者">{detail.onboarding.author || '—'}</InfoField>
            <InfoField label="来源">{detail.onboarding.source || '—'}</InfoField>
            <InfoField label="来源链接">
              {detail.onboarding.sourceUrl ? (
                isHttpUrl(detail.onboarding.sourceUrl) ? (
                  <UniversalLink
                    to={detail.onboarding.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-status-info underline"
                  >
                    {detail.onboarding.sourceUrl}
                  </UniversalLink>
                ) : (
                  <span className="break-all">{detail.onboarding.sourceUrl}</span>
                )
              ) : (
                '—'
              )}
            </InfoField>
            <InfoField label="缺失分类">
              {detail.onboarding.missingCategory
                ? `${detail.onboarding.missingCategory} 类`
                : '—'}
            </InfoField>
          </div>
          <div className="mt-3 space-y-1">
            <p className="text-[12px] font-medium text-foreground">三验结论</p>
            <ul className="space-y-1">
              {detail.onboarding.checks.map((check) => (
                <li key={check.key} className="flex items-start gap-2 text-[12px]">
                  {check.passed ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-danger" />
                  )}
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">{check.label}</span>
                    <span
                      className={
                        check.passed ? 'ml-1.5 text-status-success' : 'ml-1.5 text-status-danger'
                      }
                    >
                      {check.passed ? '通过' : '未通过'}
                    </span>
                    <p className="break-words text-[11px] text-muted-foreground">{check.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {detail.onboarding.missing.length > 0 ? (
            <div className="mt-3 space-y-1">
              <p className="text-[12px] font-medium text-foreground">缺口（missing）</p>
              <ul className="space-y-1">
                {detail.onboarding.missing.map((item: string, index: number) => (
                  <li
                    key={`onboarding-missing-${index}`}
                    className="break-words text-[12px] text-muted-foreground"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-md border border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-foreground">准入分四维明细</h2>
            <span className="tnum text-[12px] text-muted-foreground">
              总分 {agent.admissionBreakdown.total ?? '—'} / 阈值 {threshold}
            </span>
          </div>
          <ul className="space-y-1.5 text-[12px]">
            <li className="flex items-center justify-between gap-2 rounded-[4px] bg-secondary/40 px-2.5 py-1.5">
              <span className="text-foreground">基础分</span>
              <span className="tnum text-muted-foreground">固定 +50 分</span>
            </li>
            {agent.admissionBreakdown.dimensions.map((dim: AdmissionDimension) => (
              <li
                key={dim.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] bg-secondary/40 px-2.5 py-1.5"
              >
                <span className="text-foreground">
                  {dim.label}
                  <span className="tnum ml-1.5 text-[11px] text-muted-foreground">
                    {dim.raw}（上限 {dim.cap}）× {dim.weight}
                  </span>
                </span>
                <span className="tnum font-medium text-foreground">+{dim.points} 分</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted-foreground">
            按断言数、跑批数、节点数实时计算并封顶 100 分，不采用手填分数。
          </p>
        </section>

        <section className="rounded-md border border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-foreground">硬闸三项</h2>
            <span
              className={
                agent.hardGatePassed
                  ? 'inline-flex items-center rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 text-[11px] text-status-success'
                  : 'inline-flex items-center rounded-full border border-status-danger/40 bg-status-danger/10 px-2 py-0.5 text-[11px] text-status-danger'
              }
            >
              {agent.hardGatePassed ? '三项全部通过' : '存在未通过项'}
            </span>
          </div>
          <ul className="space-y-1.5">
            {agent.hardGateChecks.map((check) => (
              <li key={check.key} className="flex items-start gap-2 text-[12px]">
                {check.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-success" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-danger" />
                )}
                <div className="min-w-0">
                  <span className="font-medium text-foreground">{check.label}</span>
                  <span
                    className={
                      check.passed
                        ? 'ml-1.5 text-status-success'
                        : 'ml-1.5 text-status-danger'
                    }
                  >
                    {check.passed ? '通过' : '未通过'}
                  </span>
                  <p className="break-words text-[11px] text-muted-foreground">{check.reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-md border border-border bg-card p-4 shadow-xs">
          <h2 className="font-display mb-2 text-[15px] font-bold text-foreground">能力边界</h2>
          <div className="space-y-2 text-[12px]">
            <div>
              <p className="text-[11px] text-muted-foreground">可承域（仅绑定域参与路由）</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {agent.domains.length > 0 ? (
                  agent.domains.map((key: string) => (
                    <DomainChip
                      key={key}
                      name={domainName(key)}
                      highRisk={
                        domains.find((d: DomainInfo) => d.key === key)?.highRisk ?? false
                      }
                    />
                  ))
                ) : (
                  <span className="text-muted-foreground">未绑定域，不参与任何路由</span>
                )}
              </div>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">能力标签</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {agent.tags.length > 0 ? (
                  agent.tags.map((tag: string) => (
                    <span
                      key={tag}
                      className="rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">未填写标签</span>
                )}
              </div>
            </div>
            <p className="rounded-[4px] border border-border bg-background/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
              仅承接已绑定域的环节；进入路由前需通过硬闸三项与上架状态校验。
              {agent.hardGatePassed ? '' : ` 当前硬闸限制：${agent.hardGate || '存在未通过项'}`}
            </p>
          </div>
        </section>

        <section className="rounded-md border border-border bg-card p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-foreground">历史战绩</h2>
            <span className="tnum text-[11px] text-muted-foreground">按关联环节实时统计</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[4px] border border-border bg-background/60 px-2.5 py-2">
              <p className="text-[11px] text-muted-foreground">案例数</p>
              <p className="tnum mt-1 text-[18px] font-bold text-foreground">
                {detail.issues.length}
              </p>
            </div>
            <div className="rounded-[4px] border border-border bg-background/60 px-2.5 py-2">
              <p className="text-[11px] text-muted-foreground">成功数</p>
              <p className="tnum mt-1 text-[18px] font-bold text-status-success">
                {detail.issues.filter((issue: IssueInfo) => issue.status === 'done').length}
              </p>
            </div>
            <div className="rounded-[4px] border border-border bg-background/60 px-2.5 py-2">
              <p className="text-[11px] text-muted-foreground">成功率</p>
              <p className="tnum mt-1 text-[18px] font-bold text-foreground">
                {detail.issues.length > 0
                  ? `${Math.round(
                      (detail.issues.filter((issue: IssueInfo) => issue.status === 'done')
                        .length /
                        detail.issues.length) *
                        1000,
                    ) / 10}%`
                  : '—'}
              </p>
            </div>
          </div>
        </section>
      </div>

      <AgentProfileSection agentId={agentId} />

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-foreground">关联技能</h2>
          <span className="tnum text-[12px] text-muted-foreground">
            共 {detail.skills.length} 项
          </span>
        </div>
        {detail.skills.length === 0 ? (
          <EmptyState
            title="暂无关联技能"
            description="该智能体尚未绑定任何技能。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/skills">前往技能库</Link>
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {detail.skills.map((skill: SkillInfo) => (
              <li
                key={skill.id}
                className="rounded-md border border-border bg-card p-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-foreground">
                    {skill.name}
                  </span>
                  <span className="tnum rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                    v{skill.version}
                  </span>
                  {skill.domainKey ? (
                    <DomainChip name={domainName(skill.domainKey)} />
                  ) : null}
                  <span className="tnum text-[11px] text-muted-foreground">
                    引用 {skill.refCount}
                  </span>
                </div>
                {skill.description ? (
                  <p className="mt-1 break-words text-[12px] text-muted-foreground">
                    {skill.description}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-foreground">关联环节</h2>
          <span className="tnum text-[12px] text-muted-foreground">
            共 {detail.issues.length} 条
          </span>
        </div>
        {detail.issues.length === 0 ? (
          <EmptyState
            title="暂无关联环节"
            description="该智能体尚未承接任何工单环节。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/work">前往工作看板</Link>
              </Button>
            }
          />
        ) : (
          <ul className="space-y-2">
            {detail.issues.map((issue: IssueInfo) => (
              <li key={issue.id}>
                <Link
                  to={`/issues/${issue.id}`}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2.5 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CodePlate code={issue.code} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                    {issue.title}
                  </span>
                  <span className="tnum text-[11px] text-muted-foreground">
                    链 {issue.chainCode}
                  </span>
                  <StatusBadge status={issue.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={editOpen} onOpenChange={(open: boolean) => setEditOpen(open)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>编辑智能体</DialogTitle>
            <DialogDescription>更新画像、准入指标与硬闸；置空数值表示未填写。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="agent-name">名称</Label>
              <Input
                id="agent-name"
                value={name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
                placeholder="智能体名称"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label>绑定域</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {domains.length === 0 ? (
                  <span className="text-[12px] text-muted-foreground">暂无可选域</span>
                ) : (
                  domains.map((d: DomainInfo) => (
                    <label
                      key={d.key}
                      htmlFor={`agent-domain-${d.key}`}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2 py-1.5 text-[13px] hover:bg-accent/40"
                    >
                      <Checkbox
                        id={`agent-domain-${d.key}`}
                        checked={selectedDomains.includes(d.key)}
                        onCheckedChange={(checked: boolean | 'indeterminate') =>
                          toggleDomain(d.key, checked === true)
                        }
                      />
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="tnum text-[11px] text-muted-foreground">{d.key}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-tags">标签（逗号分隔）</Label>
              <Input
                id="agent-tags"
                value={tagsText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTagsText(e.target.value)
                }
                placeholder="如：批量接入, patrol"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-maintainer">维护人</Label>
              <Input
                id="agent-maintainer"
                value={maintainer}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setMaintainer(e.target.value)
                }
                placeholder="如：张三"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-repo">仓库地址</Label>
              <Input
                id="agent-repo"
                value={repoUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRepoUrl(e.target.value)
                }
                placeholder="https://..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-entry">入口命令</Label>
              <Input
                id="agent-entry"
                value={entryCmd}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEntryCmd(e.target.value)
                }
                placeholder="如：python main.py"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-assertions">断言数（空则未填写）</Label>
              <Input
                id="agent-assertions"
                type="number"
                min={0}
                step={1}
                value={assertions}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setAssertions(e.target.value)
                }
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-runs">运行数（空则未填写）</Label>
              <Input
                id="agent-runs"
                type="number"
                min={0}
                step={1}
                value={runs}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRuns(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-nodes">节点数（空则未填写）</Label>
              <Input
                id="agent-nodes"
                type="number"
                min={0}
                step={1}
                value={nodes}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setNodes(e.target.value)
                }
              />
            </div>

            <div className="space-y-1">
              <Label>准入分（实时计算）</Label>
              <p className="rounded-md border border-border bg-secondary/40 px-2.5 py-1.5 text-[12px] text-muted-foreground">
                当前 {agent.admissionScore ?? '—'} 分，由断言数、跑批数、节点数按公式实时计算，无需手填。
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="agent-hard-gate">硬闸阻断说明（可选，用于保留既有阻断原因）</Label>
              <Input
                id="agent-hard-gate"
                value={hardGate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setHardGate(e.target.value)
                }
                placeholder="如：内网仓库不可达"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="agent-summary">摘要</Label>
              <Textarea
                id="agent-summary"
                rows={3}
                value={summary}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setSummary(e.target.value)
                }
                placeholder="智能体能做什么"
              />
            </div>
          </div>

          {formError ? <ErrorBlock message={formError} /> : null}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditOpen(false)}
              disabled={updateMutation.isPending}
            >
              取消
            </Button>
            <Button onClick={handleSubmit} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgentDetailPage;

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import {
  AGENT_STATUSES,
  AGENT_STATUS_LABELS,
  type AgentDetailResponse,
  type AgentInfo,
  type AgentStatus,
  type AgentUpsertRequest,
  type DomainInfo,
} from '@shared/api.interface';
import {
  createAgent,
  getErrorMessage,
  getMe,
  getSettings,
  listAgents,
  listDomains,
} from '@/api/console';
import {
  AgentStatusBadge,
  DomainChip,
  EmptyState,
  ErrorBlock,
  InitialsAvatar,
  PageHeader,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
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

function toStatusFilter(value: string): 'all' | AgentStatus {
  const matched: AgentStatus | undefined = AGENT_STATUSES.find(
    (s: AgentStatus) => s === value,
  );
  return matched ?? 'all';
}

const AdmissionMeter: React.FC<{ score: number | null; threshold: number }> = ({
  score,
  threshold,
}) => {
  const hasScore: boolean = score !== null;
  const percent: number = hasScore ? Math.max(0, Math.min(100, score)) : 0;
  const thresholdPercent: number = Math.max(0, Math.min(100, threshold));
  const passed: boolean = hasScore && score >= threshold;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">准入分 / 阈值</span>
        <span className="tnum text-foreground">
          {hasScore ? score : '—'} / {threshold}
        </span>
      </div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={
            passed ? 'h-full rounded-full bg-status-success' : 'h-full rounded-full bg-status-danger'
          }
          style={{ width: `${percent}%` }}
        />
        <div
          className="absolute top-0 h-full w-0.5 bg-foreground/70"
          style={{ left: `${thresholdPercent}%` }}
          aria-hidden
        />
      </div>
    </div>
  );
};

const AgentCard: React.FC<{
  agent: AgentInfo;
  domainMap: Map<string, DomainInfo>;
  threshold: number;
}> = ({ agent, domainMap, threshold }) => (
  <Link
    to={`/team/agent/${agent.id}`}
    className="flex flex-col gap-2 rounded-md border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <div className="flex items-start gap-2">
      <InitialsAvatar name={agent.name} kind="agent" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-foreground">{agent.name}</span>
          <AgentStatusBadge status={agent.status} />
          {agent.tags.includes('未验证') ? (
            <span className="inline-flex items-center rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-status-warning">
              未验证
            </span>
          ) : null}
          {agent.tags.includes('三验通过') ? (
            <span className="inline-flex items-center rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-status-success">
              三验通过
            </span>
          ) : null}
        </div>
        <p className="truncate text-[12px] text-muted-foreground">
          维护人：{agent.maintainer || '—'}
        </p>
      </div>
    </div>

    <div className="flex flex-wrap gap-1">
      {agent.domains.length > 0 ? (
        agent.domains.map((key: string) => (
          <DomainChip
            key={key}
            name={domainMap.get(key)?.name ?? key}
            highRisk={domainMap.get(key)?.highRisk}
          />
        ))
      ) : (
        <span className="text-[11px] text-muted-foreground">未绑定域</span>
      )}
    </div>

    <p className="line-clamp-2 min-h-[2rem] text-[12px] text-muted-foreground">
      {agent.summary || '暂无摘要'}
    </p>

    <AdmissionMeter score={agent.admissionScore} threshold={threshold} />

    {agent.admissionBreakdown.total !== null ? (
      <p className="tnum text-[11px] leading-snug text-muted-foreground">
        基础 50 ·{' '}
        {agent.admissionBreakdown.dimensions
          .map((dim) => `${dim.label} ${dim.raw}→+${dim.points}`)
          .join(' · ')}
      </p>
    ) : (
      <p className="text-[11px] leading-snug text-muted-foreground">
        暂无断言、跑批或节点数据，准入分为空
      </p>
    )}

    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-muted-foreground">
        硬闸 {agent.hardGateChecks.filter((check) => check.passed).length}/3
      </span>
      <span
        className={
          agent.hardGatePassed
            ? 'truncate font-medium text-status-success'
            : 'truncate font-medium text-status-danger'
        }
        title={agent.hardGateChecks
          .filter((check) => !check.passed)
          .map((check) => `${check.label}：${check.reason}`)
          .join('；')}
      >
        {agent.hardGatePassed ? '三项通过' : agent.hardGate || '存在未通过项'}
      </span>
    </div>
  </Link>
);

const SKELETON_KEYS: number[] = [0, 1, 2, 3, 4, 5];

const AgentsSkeleton: React.FC = () => (
  <div className="space-y-4">
    <Skeleton className="h-9 w-56" />
    <Skeleton className="h-12 w-full" />
    <Skeleton className="h-9 w-full sm:w-96" />
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {SKELETON_KEYS.map((index: number) => (
        <Skeleton key={index} className="h-52 w-full" />
      ))}
    </div>
  </div>
);

const AgentsPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const newFromQuery: boolean = searchParams.get('new') === '1';

  const [keyword, setKeyword] = useState(searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | AgentStatus>(() => {
    const value: string = searchParams.get('status') ?? 'all';
    return value === 'all' ? 'all' : toStatusFilter(value);
  });
  const [domainKey, setDomainKey] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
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

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: listAgents });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: getSettings });

  const domainMap: Map<string, DomainInfo> = useMemo(
    () => new Map((domainsQuery.data ?? []).map((d: DomainInfo) => [d.key, d])),
    [domainsQuery.data],
  );
  const domains: DomainInfo[] = domainsQuery.data ?? [];
  const threshold: number = settingsQuery.data?.engine.admissionThreshold ?? 0;
  const canManageAgents: boolean =
    (effectivePermissions ?? meQuery.data?.permissions)?.canManageAgents === true;

  const createMutation = useMutation({
    mutationFn: (body: AgentUpsertRequest) => createAgent(body),
    retry: false,
    onSuccess: (data: AgentDetailResponse) => {
      void queryClient.invalidateQueries({ queryKey: ['agents'] });
      setCreateOpen(false);
      setFormError('');
      toast.success('智能体已创建');
      navigate(`/team/agent/${data.agent.id}`);
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '创建失败');
      setFormError(message);
      toast.error(message);
    },
  });

  const normalizedKeyword: string = keyword.trim().toLowerCase();

  const filteredAgents: AgentInfo[] = useMemo(() => {
    const list: AgentInfo[] = agentsQuery.data ?? [];
    return list.filter((a: AgentInfo) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (domainKey !== 'all' && !a.domains.includes(domainKey)) return false;
      if (!normalizedKeyword) return true;
      const haystack = [
        a.name,
        a.maintainer,
        a.summary,
        ...a.tags,
        ...a.domains,
        ...a.domains.map((k: string) => domainMap.get(k)?.name ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedKeyword);
    });
  }, [agentsQuery.data, statusFilter, domainKey, normalizedKeyword, domainMap]);

  const errorMessage: string = agentsQuery.error
    ? getErrorMessage(agentsQuery.error, '加载智能体失败')
    : domainsQuery.error
      ? getErrorMessage(domainsQuery.error, '加载域配置失败')
      : settingsQuery.error
        ? getErrorMessage(settingsQuery.error, '加载引擎设置失败')
        : '';

  const isLoading: boolean =
    agentsQuery.isLoading || domainsQuery.isLoading || settingsQuery.isLoading;

  useEffect(() => {
    if (!newFromQuery || !canManageAgents) return;
    setName('');
    setSelectedDomains([]);
    setTagsText('');
    setRepoUrl('');
    setEntryCmd('');
    setAssertions('');
    setRuns('');
    setNodes('');
    setMaintainer('');
    setHardGate('');
    setSummary('');
    setFormError('');
    setCreateOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [newFromQuery, canManageAgents, searchParams, setSearchParams]);

  const handleRetry = (): void => {
    void agentsQuery.refetch();
    void domainsQuery.refetch();
    void settingsQuery.refetch();
  };

  const clearFilters = (): void => {
    setKeyword('');
    setStatusFilter('all');
    setDomainKey('all');
  };

  const openCreateDialog = (): void => {
    setName('');
    setSelectedDomains([]);
    setTagsText('');
    setRepoUrl('');
    setEntryCmd('');
    setAssertions('');
    setRuns('');
    setNodes('');
    setMaintainer('');
    setHardGate('');
    setSummary('');
    setFormError('');
    setCreateOpen(true);
  };

  const toggleDomain = (key: string, checked: boolean): void => {
    setSelectedDomains((prev: string[]) => {
      if (checked) {
        return prev.includes(key) ? prev : [...prev, key];
      }
      return prev.filter((k: string) => k !== key);
    });
  };

  const handleCreate = (): void => {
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
    createMutation.mutate(body);
  };

  if (isLoading) {
    return <AgentsSkeleton />;
  }

  const hasFilters: boolean =
    keyword.trim() !== '' || statusFilter !== 'all' || domainKey !== 'all';

  return (
    <div className="space-y-4">
      <PageHeader
        title="能力目录"
        subtitle="智能体登记、准入分与上架状态"
        actions={
          canManageAgents ? (
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" aria-hidden />
              新建智能体
            </Button>
          ) : null
        }
      />

      {errorMessage ? (
        <ErrorBlock message={errorMessage} onRetry={handleRetry} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-[13px] text-muted-foreground">
            <span>
              准入阈值来自引擎设置，当前为{' '}
              <span className="tnum font-semibold text-foreground">{threshold}</span> 分，
              准入分达到阈值且无硬闸才可上架。
            </span>
            <Link to="/settings" className="text-primary underline">
              前往设置
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={keyword}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setKeyword(e.target.value)
                }
                placeholder="搜索名称 / 维护人 / 标签"
                className="pl-8"
                aria-label="搜索智能体"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v: string) => setStatusFilter(toStatusFilter(v))}
            >
              <SelectTrigger className="w-[148px]" aria-label="按状态筛选">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {AGENT_STATUSES.map((s: AgentStatus) => (
                  <SelectItem key={s} value={s}>
                    {AGENT_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={domainKey} onValueChange={(v: string) => setDomainKey(v)}>
              <SelectTrigger className="w-[168px]" aria-label="按域筛选">
                <SelectValue placeholder="全部域" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部域</SelectItem>
                {domains.map((d: DomainInfo) => (
                  <SelectItem key={d.key} value={d.key}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                清空筛选
              </Button>
            ) : null}
          </div>

          {filteredAgents.length === 0 ? (
            <EmptyState
              title={hasFilters ? '没有匹配的智能体' : '能力目录还是空的'}
              description={
                hasFilters
                  ? '换个关键词、状态或域再试，或清空当前筛选条件。'
                  : '登记一个智能体后，就可以在路由指派中参与候选打分。'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    清空筛选
                  </Button>
                ) : canManageAgents ? (
                  <Button size="sm" onClick={openCreateDialog}>
                    <Plus className="h-4 w-4" aria-hidden />
                    新建智能体
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/team">查看团队</Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredAgents.map((a: AgentInfo) => (
                <AgentCard key={a.id} agent={a} domainMap={domainMap} threshold={threshold} />
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={createOpen} onOpenChange={(open: boolean) => setCreateOpen(open)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>新建智能体</DialogTitle>
            <DialogDescription>登记智能体画像与准入指标；空数值字段表示未填写。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="new-agent-name">名称</Label>
              <Input
                id="new-agent-name"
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
                      htmlFor={`new-agent-domain-${d.key}`}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2 py-1.5 text-[13px] hover:bg-accent/40"
                    >
                      <Checkbox
                        id={`new-agent-domain-${d.key}`}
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
              <Label htmlFor="new-agent-tags">标签（逗号分隔）</Label>
              <Input
                id="new-agent-tags"
                value={tagsText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTagsText(e.target.value)
                }
                placeholder="如：巡检, 自动化"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-maintainer">维护人</Label>
              <Input
                id="new-agent-maintainer"
                value={maintainer}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setMaintainer(e.target.value)
                }
                placeholder="如：张三"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-repo">仓库地址</Label>
              <Input
                id="new-agent-repo"
                value={repoUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRepoUrl(e.target.value)
                }
                placeholder="https://..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-entry">入口命令</Label>
              <Input
                id="new-agent-entry"
                value={entryCmd}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEntryCmd(e.target.value)
                }
                placeholder="如：python main.py"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-assertions">断言数（空则 null）</Label>
              <Input
                id="new-agent-assertions"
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
              <Label htmlFor="new-agent-runs">运行数（空则 null）</Label>
              <Input
                id="new-agent-runs"
                type="number"
                min={0}
                step={1}
                value={runs}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRuns(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-nodes">节点数（空则 null）</Label>
              <Input
                id="new-agent-nodes"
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
                按断言数、跑批数、节点数实时计算，无需手填。
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-agent-hard-gate">硬闸阻断说明（可选）</Label>
              <Input
                id="new-agent-hard-gate"
                value={hardGate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setHardGate(e.target.value)
                }
                placeholder="如：内网仓库不可达"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="new-agent-summary">摘要</Label>
              <Textarea
                id="new-agent-summary"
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
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
            >
              取消
            </Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? '创建中…' : '创建'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgentsPage;

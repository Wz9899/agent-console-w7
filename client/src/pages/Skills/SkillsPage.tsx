import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Pencil, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { AgentInfo, DomainInfo, SkillInfo, SkillUpsertRequest } from '@shared/api.interface';
import {
  createSkill,
  getErrorMessage,
  getMe,
  listAgents,
  listDomains,
  listSkills,
  updateSkill,
} from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Checkbox } from '@client/src/components/ui/checkbox';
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
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Textarea } from '@client/src/components/ui/textarea';
import { DomainChip, EmptyState, ErrorBlock, PageHeader } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';

const NONE_DOMAIN = '__none__';

interface SkillFormState {
  name: string;
  domainKey: string;
  description: string;
  content: string;
  agentIds: string[];
}

const emptySkillForm = (): SkillFormState => ({
  name: '',
  domainKey: '',
  description: '',
  content: '',
  agentIds: [],
});

interface SkillDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: SkillInfo | null;
  domains: DomainInfo[];
  agents: AgentInfo[];
}

const SkillDialog: React.FC<SkillDialogProps> = ({
  open,
  onOpenChange,
  editing,
  domains,
  agents,
}) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SkillFormState>(emptySkillForm);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(
      editing
        ? {
            name: editing.name,
            domainKey: editing.domainKey ?? '',
            description: editing.description ?? '',
            content: editing.content ?? '',
            agentIds: editing.agentIds ?? [],
          }
        : emptySkillForm(),
    );
    setFormError('');
  }, [open, editing]);

  const saveMutation = useMutation({
    mutationFn: (payload: { id: string | null; body: SkillUpsertRequest }) =>
      payload.id ? updateSkill(payload.id, payload.body) : createSkill(payload.body),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['skills'] });
      toast.success(editing ? '技能已更新' : '技能已创建');
      onOpenChange(false);
    },
    onError: (err: unknown) => setFormError(getErrorMessage(err, '保存技能失败')),
  });

  const toggleAgent = (agentId: string, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      agentIds: checked
        ? Array.from(new Set([...prev.agentIds, agentId]))
        : prev.agentIds.filter((id) => id !== agentId),
    }));
  };

  const handleSubmit = () => {
    setFormError('');
    const name = form.name.trim();
    if (!name) {
      setFormError('技能名称不能为空');
      return;
    }
    saveMutation.mutate({
      id: editing ? editing.id : null,
      body: {
        name,
        domainKey: form.domainKey,
        description: form.description.trim(),
        content: form.content,
        agentIds: form.agentIds,
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[96vw] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">{editing ? '编辑技能' : '新建技能'}</DialogTitle>
          <DialogDescription>
            技能按所属域沉淀做法，可关联多个智能体；保存后立即出现在技能库。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label htmlFor="skill-name" className="mb-1 block text-[12px] font-medium text-foreground">
              技能名称
            </label>
            <Input
              id="skill-name"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="例如：客户交付数据看板搭建"
              className="h-8 text-[13px]"
            />
          </div>

          <div>
            <label htmlFor="skill-domain" className="mb-1 block text-[12px] font-medium text-foreground">
              所属域
            </label>
            <Select
              value={form.domainKey === '' ? NONE_DOMAIN : form.domainKey}
              onValueChange={(value) =>
                setForm((prev) => ({ ...prev, domainKey: value === NONE_DOMAIN ? '' : value }))
              }
            >
              <SelectTrigger
                id="skill-domain"
                className="h-8 w-full text-[13px]"
                aria-label="所属域"
              >
                <SelectValue placeholder="选择所属域" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_DOMAIN}>未指定域</SelectItem>
                {domains.map((domain) => (
                  <SelectItem key={domain.key} value={domain.key}>
                    {domain.name}（{domain.key}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="skill-description"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              描述
            </label>
            <Textarea
              id="skill-description"
              value={form.description}
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="说明适用场景与关键步骤"
              className="min-h-16 text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="skill-content"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              技能内容
            </label>
            <Textarea
              id="skill-content"
              value={form.content}
              onChange={(event) => setForm((prev) => ({ ...prev, content: event.target.value }))}
              placeholder="详细步骤、脚本片段或检查清单"
              className="min-h-32 font-mono text-[12px]"
            />
          </div>

          <div>
            <p className="mb-1 text-[12px] font-medium text-foreground">关联智能体</p>
            {agents.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">暂无可关联智能体</p>
            ) : (
              <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-[4px] border border-border p-2 sm:grid-cols-2">
                {agents.map((agent) => (
                  <label
                    key={agent.id}
                    className="flex cursor-pointer items-center gap-2 rounded-[4px] px-1 py-0.5 text-[13px] hover:bg-accent/60"
                  >
                    <Checkbox
                      checked={form.agentIds.includes(agent.id)}
                      onCheckedChange={(checked) => toggleAgent(agent.id, checked === true)}
                      aria-label={`关联智能体 ${agent.name}`}
                    />
                    <span className="truncate">{agent.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {formError ? <ErrorBlock message={formError} /> : null}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[12px]"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            size="sm"
            className="h-8 text-[12px]"
            disabled={saveMutation.isPending}
            onClick={handleSubmit}
          >
            {saveMutation.isPending ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const SkillsPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const [searchParams, setSearchParams] = useSearchParams();
  const newFromQuery: boolean = searchParams.get('new') === '1';
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SkillInfo | null>(null);

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const skillsQuery = useQuery({ queryKey: ['skills'], queryFn: listSkills });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: listAgents });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });

  const canManage = (effectivePermissions ?? meQuery.data?.permissions)?.canManageAgents ?? false;

  useEffect(() => {
    if (!newFromQuery || !canManage) return;
    setEditing(null);
    setDialogOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [newFromQuery, canManage, searchParams, setSearchParams]);
  const domains: DomainInfo[] = useMemo(() => domainsQuery.data ?? [], [domainsQuery.data]);
  const agents: AgentInfo[] = useMemo(() => agentsQuery.data ?? [], [agentsQuery.data]);
  const skills: SkillInfo[] = skillsQuery.data ?? [];

  const domainByKey = useMemo(() => {
    const map = new Map<string, DomainInfo>();
    domains.forEach((domain) => map.set(domain.key, domain));
    return map;
  }, [domains]);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    agents.forEach((agent) => map.set(agent.id, agent.name));
    return map;
  }, [agents]);

  const filteredSkills = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return skills.filter((skill) => {
      if (domainFilter !== 'all' && skill.domainKey !== domainFilter) return false;
      if (!keyword) return true;
      const domainName = domainByKey.get(skill.domainKey)?.name ?? '';
      return (
        skill.name.toLowerCase().includes(keyword) ||
        (skill.description ?? '').toLowerCase().includes(keyword) ||
        (skill.domainKey ?? '').toLowerCase().includes(keyword) ||
        domainName.toLowerCase().includes(keyword)
      );
    });
  }, [skills, search, domainFilter, domainByKey]);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (skill: SkillInfo) => {
    setEditing(skill);
    setDialogOpen(true);
  };

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="技能库"
        subtitle="按域沉淀可复用的做法与脚本，关联到智能体；引用次数按实际被引用的环节与域动态统计。"
        actions={
          canManage ? (
            <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新建技能
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索技能名称或描述"
            aria-label="搜索技能"
            className="h-8 pl-8 text-[13px]"
          />
        </div>
        <Select value={domainFilter} onValueChange={setDomainFilter}>
          <SelectTrigger size="sm" className="h-8 w-44 text-[13px]" aria-label="按域筛选">
            <SelectValue placeholder="全部域" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部域</SelectItem>
            {domains.map((domain) => (
              <SelectItem key={domain.key} value={domain.key}>
                {domain.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="tnum ml-auto text-[12px] text-muted-foreground">
          共 {filteredSkills.length} 条
        </span>
      </div>

      {skillsQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="space-y-2 rounded-md border border-border bg-card p-3 shadow-xs"
            >
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
      ) : skillsQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(skillsQuery.error, '加载技能库失败')}
          onRetry={() => skillsQuery.refetch()}
        />
      ) : filteredSkills.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title={skills.length === 0 ? '还没有技能' : '没有匹配的技能'}
          description={
            skills.length === 0
              ? '把常见做法沉淀为技能，便于智能体和成员复用。'
              : '调整搜索关键词或切换域筛选。'
          }
          action={
            skills.length === 0 ? (
              canManage ? (
                <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  新建技能
                </Button>
              ) : null
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-[12px]"
                onClick={() => {
                  setSearch('');
                  setDomainFilter('all');
                }}
              >
                清空筛选
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredSkills.map((skill) => {
            const domain = domainByKey.get(skill.domainKey);
            const linkedAgents = (skill.agentIds ?? [])
              .map((id) => agentNameById.get(id))
              .filter((name): name is string => typeof name === 'string' && name.length > 0);
            return (
              <article
                key={skill.id}
                className="flex flex-col gap-2 rounded-md border border-border bg-card p-3 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2
                    className="font-display min-w-0 truncate text-[15px] font-bold text-foreground"
                    title={skill.name}
                  >
                    {skill.name}
                  </h2>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="tnum rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground">
                      v{skill.version}
                    </span>
                    {canManage ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`编辑技能 ${skill.name}`}
                        onClick={() => openEdit(skill)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {domain ? (
                    <DomainChip name={domain.name} highRisk={domain.highRisk} />
                  ) : (
                    <span className="text-[11px] text-muted-foreground">未指定域</span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-[3px] border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    引用
                    <span className="tnum font-semibold text-foreground">{skill.refCount}</span>
                    次
                  </span>
                </div>

                <p className="line-clamp-3 text-[13px] leading-relaxed text-muted-foreground">
                  {skill.description || '暂无描述'}
                </p>

                <div className="mt-auto border-t border-border pt-2 text-[11px] text-muted-foreground">
                  <span>关联智能体：</span>
                  {linkedAgents.length > 0 ? (
                    <span className="text-foreground">{linkedAgents.join('、')}</span>
                  ) : (
                    <span>未关联智能体</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <SkillDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        domains={domains}
        agents={agents}
      />
    </div>
  );
};

export default SkillsPage;

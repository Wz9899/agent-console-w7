import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import type { AutomationInfo, AutomationUpsertRequest } from '@shared/api.interface';
import {
  createAutomation,
  getErrorMessage,
  getMe,
  listAutomations,
  toggleAutomation,
  updateAutomation,
} from '@client/src/api/console';
import { Badge } from '@client/src/components/ui/badge';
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
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import { EmptyState, ErrorBlock, PageHeader, fmtDateTime } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';

const TRIGGER_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'chain_created', label: '建链后' },
  { value: 'issue_status', label: '环节状态变化' },
  { value: 'sla_overdue', label: 'SLA 逾期' },
  { value: 'status_handoff', label: '状态自动交接' },
  { value: 'approval_writeback', label: '审批回写链' },
  { value: 'new_request_chain', label: '新诉求自动建链' },
];

const triggerLabel = (triggerType: string): string => {
  const found = TRIGGER_TYPE_OPTIONS.find((option) => option.value === triggerType);
  return found ? found.label : triggerType || '未设置';
};

const formatConfig = (config: string): string => {
  const trimmed = (config ?? '').trim();
  if (!trimmed) return '{}';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return trimmed;
  }
};

interface AutomationFormState {
  name: string;
  description: string;
  triggerType: string;
  config: string;
}

interface AutomationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: AutomationInfo | null;
}

const AutomationDialog: React.FC<AutomationDialogProps> = ({ open, onOpenChange, editing }) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<AutomationFormState>({
    name: '',
    description: '',
    triggerType: 'chain_created',
    config: '{}',
  });
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(
      editing
        ? {
            name: editing.name,
            description: editing.description ?? '',
            triggerType: editing.triggerType || 'chain_created',
            config: editing.config || '{}',
          }
        : {
            name: '',
            description: '',
            triggerType: 'chain_created',
            config: '{}',
          },
    );
    setFormError('');
  }, [open, editing]);

  const triggerOptions = useMemo(() => {
    const current = form.triggerType;
    if (current && !TRIGGER_TYPE_OPTIONS.some((option) => option.value === current)) {
      return [...TRIGGER_TYPE_OPTIONS, { value: current, label: current }];
    }
    return TRIGGER_TYPE_OPTIONS;
  }, [form.triggerType]);

  const saveMutation = useMutation({
    mutationFn: (payload: { id: string | null; body: AutomationUpsertRequest }) =>
      payload.id ? updateAutomation(payload.id, payload.body) : createAutomation(payload.body),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automations'] });
      toast.success(editing ? '自动化规则已更新' : '自动化规则已创建');
      onOpenChange(false);
    },
    onError: (err: unknown) => setFormError(getErrorMessage(err, '保存自动化规则失败')),
  });

  const handleSubmit = () => {
    setFormError('');
    const name = form.name.trim();
    if (!name) {
      setFormError('规则名称不能为空');
      return;
    }
    if (!form.triggerType) {
      setFormError('请选择触发类型');
      return;
    }
    saveMutation.mutate({
      id: editing ? editing.id : null,
      body: {
        name,
        description: form.description.trim(),
        triggerType: form.triggerType,
        config: form.config.trim() || '{}',
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[96vw] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">
            {editing ? '编辑自动化规则' : '新建自动化规则'}
          </DialogTitle>
          <DialogDescription>触发类型与配置保存后即时生效；配置需为合法 JSON。</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="automation-name"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              规则名称
            </label>
            <Input
              id="automation-name"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="例如：SLA 逾期提醒"
              className="h-8 text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="automation-description"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              描述
            </label>
            <Textarea
              id="automation-description"
              value={form.description}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, description: event.target.value }))
              }
              placeholder="说明这条规则做什么"
              className="min-h-16 text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="automation-trigger"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              触发类型
            </label>
            <Select
              value={form.triggerType}
              onValueChange={(value) => setForm((prev) => ({ ...prev, triggerType: value }))}
            >
              <SelectTrigger
                id="automation-trigger"
                className="h-8 w-full text-[13px]"
                aria-label="触发类型"
              >
                <SelectValue placeholder="选择触发类型" />
              </SelectTrigger>
              <SelectContent>
                {triggerOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}（{option.value}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="automation-config"
              className="mb-1 block text-[12px] font-medium text-foreground"
            >
              配置（JSON）
            </label>
            <Textarea
              id="automation-config"
              value={form.config}
              onChange={(event) => setForm((prev) => ({ ...prev, config: event.target.value }))}
              placeholder='例如：{"thresholdHours": 24}'
              className="min-h-32 font-mono text-[12px]"
            />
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

const AutomationsPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AutomationInfo | null>(null);

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const automationsQuery = useQuery({ queryKey: ['automations'], queryFn: listAutomations });
  const canManage = (effectivePermissions ?? meQuery.data?.permissions)?.canManage ?? false;
  const automations: AutomationInfo[] = automationsQuery.data ?? [];

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; enabled: boolean }) =>
      toggleAutomation(payload.id, payload.enabled),
    retry: false,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['automations'] });
      toast.success(variables.enabled ? '已启用自动化' : '已停用自动化');
    },
    onError: (err: unknown, variables) => {
      toast.error(getErrorMessage(err, '切换失败，已恢复原状态'));
      queryClient.invalidateQueries({ queryKey: ['automations'] });
      void variables;
    },
  });

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (item: AutomationInfo) => {
    setEditing(item);
    setDialogOpen(true);
  };

  const handleToggle = (item: AutomationInfo, enabled: boolean) => {
    if (!canManage) {
      toast.error('仅管理员可启停自动化规则');
      return;
    }
    toggleMutation.mutate({ id: item.id, enabled });
  };

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="自动化"
        subtitle="规则开关真实生效：状态自动交接、审批回写链、SLA 逾期扫描、新诉求自动建链均按启用状态执行。"
        actions={
          canManage ? (
            <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新建规则
            </Button>
          ) : null
        }
      />

      {automationsQuery.isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2.5 rounded-md border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-6 w-14 rounded-full" />
              </div>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ))}
        </div>
      ) : automationsQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(automationsQuery.error, '加载自动化规则失败')}
          onRetry={() => automationsQuery.refetch()}
        />
      ) : automations.length === 0 ? (
        <EmptyState
          icon={<Workflow className="h-5 w-5" />}
          title="还没有自动化规则"
          description="创建规则后，交接、审批回写、逾期扫描与新诉求建链会按开关运行。"
          action={
            canManage ? (
              <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                新建规则
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {automations.map((item) => (
            <article
              key={item.id}
              className="flex flex-col gap-2.5 rounded-md border border-border bg-card p-3 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/50 hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="font-display truncate text-[15px] font-bold text-foreground">
                      {item.name}
                    </h2>
                    <Badge variant="outline" className="text-[11px] font-medium">
                      {triggerLabel(item.triggerType)}
                    </Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{item.key}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">
                    {item.enabled ? '已启用' : '已停用'}
                  </span>
                  <Switch
                    checked={item.enabled}
                    disabled={!canManage || toggleMutation.isPending}
                    onCheckedChange={(checked) => handleToggle(item, checked)}
                    aria-label={`${item.enabled ? '停用' : '启用'}自动化 ${item.name}`}
                    title={!canManage ? '仅管理员可启停自动化规则' : undefined}
                  />
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`编辑自动化 ${item.name}`}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>

              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {item.description || '暂无描述'}
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                <span>
                  运行 <span className="tnum font-semibold text-foreground">{item.runCount}</span> 次
                </span>
                <span>
                  最近运行：
                  <span className="tnum text-foreground">{fmtDateTime(item.lastRunAt)}</span>
                </span>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">配置</p>
                <pre className="kanban-scroll max-h-40 overflow-auto rounded-[4px] border border-border bg-secondary/50 p-2 font-mono text-[11px] leading-relaxed text-secondary-foreground">
                  {formatConfig(item.config)}
                </pre>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">最近日志</p>
                {item.logs.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">暂无运行记录</p>
                ) : (
                  <ul className="kanban-scroll max-h-40 space-y-1 overflow-y-auto">
                    {item.logs.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-start justify-between gap-2 rounded-[4px] bg-secondary/40 px-2 py-1 text-[12px]"
                      >
                        <span className="min-w-0 break-words text-secondary-foreground">
                          {log.detail || '—'}
                        </span>
                        <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                          {fmtDateTime(log.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <AutomationDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />
    </div>
  );
};

export default AutomationsPage;

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Lock,
  Pencil,
  Plug,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import type {
  AgentInfo,
  CredentialRequirement,
  CredentialSource,
  DomainInfo,
  EngineSettings,
  FeishuAdapterInfo,
  MemberInfo,
  NotifyPrefs,
  SaveDomainRequest,
} from '@shared/api.interface';
import {
  CREDENTIAL_SOURCES,
  CREDENTIAL_SOURCE_LABELS,
  MEMBER_ROLE_LABELS,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getMe,
  getNotifyPrefs,
  getSettings,
  listAgents,
  listDomains,
  listMembers,
  saveDomain,
  updateNotifyPrefs,
  updateSettings,
  type EnginePatch,
  type SettingsResponse,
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
import { Switch } from '@client/src/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@client/src/components/ui/tabs';
import { Textarea } from '@client/src/components/ui/textarea';
import { CardShell, EmptyState, ErrorBlock, PageHeader } from '@client/src/components/console/shared';
import { PaginationBar } from '@client/src/components/console/PaginationBar';
import { useRolePreview } from '@client/src/components/console/role-preview';
import MembersSection from './MembersSection';
import { cn } from '@/lib/utils';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const SectionHeading: React.FC<{ title: string; hint?: string; right?: React.ReactNode }> = ({
  title,
  hint,
  right,
}) => (
  <div className="flex flex-wrap items-start justify-between gap-2">
    <div className="min-w-0">
      <h2 className="font-display text-[15px] font-bold text-foreground">{title}</h2>
      {hint ? <p className="mt-0.5 text-[12px] text-muted-foreground">{hint}</p> : null}
    </div>
    {right}
  </div>
);

const Field: React.FC<{
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, htmlFor, hint, children }) => (
  <div className="space-y-1">
    <label htmlFor={htmlFor} className="block text-[12px] font-medium text-foreground">
      {label}
    </label>
    {children}
    {hint ? <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p> : null}
  </div>
);

const ReadOnlyNotice: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex items-center gap-2 rounded-md border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-[12px] text-status-warning">
    <Lock className="h-3.5 w-3.5 shrink-0" />
    <span>{text}</span>
  </div>
);

const FeishuStatusBadge: React.FC<{ status: 'pending' | 'configured' }> = ({ status }) => {
  if (status === 'configured') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-status-success/40 bg-status-success/10 px-2 py-0.5 text-[11px] font-medium text-status-success">
        <CheckCircle2 className="h-3 w-3" />
        已配置
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
      <AlertTriangle className="h-3 w-3" />
      待接入
    </span>
  );
};

const pickString = (source: unknown, keys: string[]): string => {
  if (!source || typeof source !== 'object') return '';
  const record = source as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return '';
};

interface FeishuLinkDisplay {
  title: string;
  url: string;
  note: string;
}

const toLinkDisplay = (link: unknown): FeishuLinkDisplay => ({
  title: pickString(link, ['label', 'name', 'title']) || '飞书链接',
  url: pickString(link, ['url']),
  note: pickString(link, ['note', 'description']),
});

const CREDENTIAL_SOURCE_ADAPTER: Partial<Record<CredentialSource, FeishuAdapterInfo['key']>> = {
  feishu_approval: 'entry',
  gitlab: 'fact',
  ci: 'fact',
  asset: 'fact',
};

const isExternalCredentialSource = (source: CredentialSource | undefined): boolean =>
  source !== undefined && source !== 'manual';

const isCredentialSourceConnected = (
  source: CredentialSource | undefined,
  engine: EngineSettings,
): boolean => {
  if (!isExternalCredentialSource(source) || !source) return true;
  const adapterKey = CREDENTIAL_SOURCE_ADAPTER[source];
  if (adapterKey) {
    const adapter = engine.adapters.find((item) => item.key === adapterKey);
    if (adapter) return adapter.status === 'configured';
  }
  return engine.feishuStatus === 'configured';
};

const toCredentialSource = (value: string): CredentialSource => {
  const found = CREDENTIAL_SOURCES.find((source) => source === value);
  return found ?? 'manual';
};

/* ------------------------------ 引擎参数 ------------------------------ */

interface EngineFormState {
  admissionThreshold: string;
  capability: string;
  success: string;
  capacity: string;
  slaDefault: string;
  slaHighRisk: string;
  feishuWebhook: string;
}

const toEngineForm = (engine: EngineSettings): EngineFormState => ({
  admissionThreshold: String(engine.admissionThreshold),
  capability: String(engine.routeWeights.capability),
  success: String(engine.routeWeights.success),
  capacity: String(engine.routeWeights.capacity),
  slaDefault: String(engine.slaHours.default),
  slaHighRisk: String(engine.slaHours.highRisk),
  feishuWebhook: engine.feishuWebhook ?? '',
});

const EngineSection: React.FC<{ engine: EngineSettings; canManage: boolean }> = ({
  engine,
  canManage,
}) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EngineFormState>(() => toEngineForm(engine));
  const [errorText, setErrorText] = useState('');

  const saveMutation = useMutation({
    mutationFn: (patch: EnginePatch) => updateSettings(patch),
    retry: false,
    onSuccess: () => {
      setErrorText('');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.success('引擎参数已保存');
    },
    onError: (err: unknown) => setErrorText(getErrorMessage(err, '保存引擎参数失败')),
  });

  const updateField = (key: keyof EngineFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const weightSum =
    Number(form.capability) + Number(form.success) + Number(form.capacity);

  const handleSave = () => {
    setErrorText('');
    const threshold = Number(form.admissionThreshold);
    const capability = Number(form.capability);
    const success = Number(form.success);
    const capacity = Number(form.capacity);
    const slaDefault = Number(form.slaDefault);
    const slaHighRisk = Number(form.slaHighRisk);
    const numbers: number[] = [threshold, capability, success, capacity, slaDefault, slaHighRisk];
    if (numbers.some((value: number) => !Number.isFinite(value))) {
      setErrorText('请填写有效的数字');
      return;
    }
    saveMutation.mutate({
      admissionThreshold: threshold,
      routeWeights: { capability, success, capacity },
      slaHours: { default: slaDefault, highRisk: slaHighRisk },
      feishuWebhook: form.feishuWebhook.trim(),
    });
  };

  return (
    <div className="space-y-3">
      {!canManage ? (
        <ReadOnlyNotice text="仅管理员可修改 · 当前为只读查看，控件已禁用" />
      ) : null}

      <CardShell className="space-y-3">
        <SectionHeading title="准入与路由" hint="准入阈值影响智能体能否上架，权重影响路由打分。" />

        <div className="grid gap-3 md:grid-cols-2">
          <Field
            label="准入阈值"
            htmlFor="engine-threshold"
            hint="0-100；准入分低于阈值的智能体会被下架，不可承接环节。"
          >
            <Input
              id="engine-threshold"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              value={form.admissionThreshold}
              disabled={!canManage}
              onChange={(event) => updateField('admissionThreshold', event.target.value)}
              className="h-8 text-[13px]"
            />
          </Field>
          <Field
            label="飞书群 webhook"
            htmlFor="engine-webhook"
            hint="填写后由后端计算飞书接入状态；留空表示未配置。"
          >
            <Input
              id="engine-webhook"
              value={form.feishuWebhook}
              disabled={!canManage}
              onChange={(event) => updateField('feishuWebhook', event.target.value)}
              placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
              className="h-8 text-[13px]"
            />
          </Field>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-foreground">路由权重</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="能力 capability" htmlFor="engine-w-capability">
              <Input
                id="engine-w-capability"
                type="number"
                inputMode="decimal"
                min={0}
                value={form.capability}
                disabled={!canManage}
                onChange={(event) => updateField('capability', event.target.value)}
                className="h-8 text-[13px]"
              />
            </Field>
            <Field label="成功率 success" htmlFor="engine-w-success">
              <Input
                id="engine-w-success"
                type="number"
                inputMode="decimal"
                min={0}
                value={form.success}
                disabled={!canManage}
                onChange={(event) => updateField('success', event.target.value)}
                className="h-8 text-[13px]"
              />
            </Field>
            <Field label="余量 capacity" htmlFor="engine-w-capacity">
              <Input
                id="engine-w-capacity"
                type="number"
                inputMode="decimal"
                min={0}
                value={form.capacity}
                disabled={!canManage}
                onChange={(event) => updateField('capacity', event.target.value)}
                className="h-8 text-[13px]"
              />
            </Field>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            路由总分 =（能力 × capability + 成功率 × success + 余量 × capacity）÷ 权重之和；三项为非负数且总和需大于 0，当前合计{' '}
            <span
              className={cn(
                'tnum font-semibold',
                Number.isFinite(weightSum) && weightSum > 0
                  ? 'text-foreground'
                  : 'text-status-danger',
              )}
            >
              {Number.isFinite(weightSum) ? weightSum : '—'}
            </span>
            。
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="SLA 小时数（普通域）" htmlFor="engine-sla-default" hint="1-720 小时。">
            <Input
              id="engine-sla-default"
              type="number"
              inputMode="decimal"
              min={1}
              max={720}
              value={form.slaDefault}
              disabled={!canManage}
              onChange={(event) => updateField('slaDefault', event.target.value)}
              className="h-8 text-[13px]"
            />
          </Field>
          <Field label="SLA 小时数（高风险域）" htmlFor="engine-sla-highrisk" hint="1-720 小时。">
            <Input
              id="engine-sla-highrisk"
              type="number"
              inputMode="decimal"
              min={1}
              max={720}
              value={form.slaHighRisk}
              disabled={!canManage}
              onChange={(event) => updateField('slaHighRisk', event.target.value)}
              className="h-8 text-[13px]"
            />
          </Field>
        </div>

        {errorText ? <ErrorBlock message={errorText} /> : null}

        <div className="flex items-center justify-end">
          <Button
            size="sm"
            className="h-8 text-[12px]"
            disabled={!canManage || saveMutation.isPending}
            title={!canManage ? '仅管理员可修改' : undefined}
            onClick={handleSave}
          >
            {saveMutation.isPending ? '保存中…' : '保存引擎参数'}
          </Button>
        </div>
      </CardShell>
    </div>
  );
};

/* ------------------------------ 飞书接入 ------------------------------ */

interface FeishuSectionProps {
  engine: EngineSettings;
  feishuLinks: SettingsResponse['feishuLinks'];
}

const FeishuSection: React.FC<FeishuSectionProps> = ({ engine, feishuLinks }) => {
  const links: FeishuLinkDisplay[] = useMemo(
    () => (feishuLinks ?? []).map((link) => toLinkDisplay(link)),
    [feishuLinks],
  );
  const adapters: FeishuAdapterInfo[] = engine.adapters ?? [];

  return (
    <div className="space-y-3">
      <CardShell className="space-y-3">
        <SectionHeading
          title="飞书接入状态"
          hint="未接通的能力不会实际生效，也不会伪装为可用。"
          right={<FeishuStatusBadge status={engine.feishuStatus} />}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
          <span>
            webhook：
            <span className="font-mono text-[11px] text-foreground">
              {engine.feishuWebhook ? engine.feishuWebhook : '未配置'}
            </span>
          </span>
          <span>
            状态：{engine.feishuStatus === 'configured' ? '已接通' : '待接入'}
          </span>
        </div>
        {engine.feishuStatus !== 'configured' ? (
          <p className="rounded-[4px] border border-status-warning/40 bg-status-warning/10 px-2 py-1.5 text-[12px] text-status-warning">
            飞书接入尚未接通：当前不会推送群消息，也不会从飞书侧回拉凭证或事实。
          </p>
        ) : null}
      </CardShell>

      <CardShell className="space-y-3">
        <SectionHeading title="适配层" hint="身份层 / 入口层 / 事实层 / 出口层，按各自状态如实展示。" />
        <div className="grid gap-3 md:grid-cols-2">
          {adapters.map((adapter) => (
            <div
              key={adapter.key}
              className="flex flex-col gap-2 rounded-md border border-border bg-secondary/30 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-display text-[14px] font-bold text-foreground">
                      {adapter.name}
                    </h3>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {adapter.key}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                    {adapter.description}
                  </p>
                </div>
                <FeishuStatusBadge status={adapter.status} />
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                配置指引：{adapter.configHint || '—'}
              </p>
              <pre className="kanban-scroll max-h-24 overflow-auto rounded-[4px] border border-border bg-card p-2 font-mono text-[11px] leading-relaxed text-foreground">
                {adapter.config ? adapter.config : '未配置'}
              </pre>
              {adapter.status !== 'configured' ? (
                <p className="text-[11px] text-status-warning">
                  该层待接入，不会实际触发。
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </CardShell>

      <CardShell className="space-y-3">
        <SectionHeading title="飞书链接" hint="入口表单、数据底座与使用说明链接。" />
        {links.length === 0 ? (
          <EmptyState
            icon={<Plug className="h-5 w-5" />}
            title="暂无飞书链接"
            description="当前没有可展示的飞书入口链接。"
            action={
              <Button asChild size="sm" variant="outline">
                <Link to="/work">前往工作看板</Link>
              </Button>
            }
          />
        ) : (
          <ul className="space-y-2">
            {links.map((link, index) => (
              <li
                key={`${link.url}-${index}`}
                className="flex flex-col gap-0.5 rounded-[4px] border border-border bg-secondary/30 px-2 py-1.5"
              >
                <span className="text-[13px] font-medium text-foreground">{link.title}</span>
                {link.url ? (
                  <UniversalLink
                    to={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-[12px] text-primary hover:underline"
                  >
                    {link.url}
                  </UniversalLink>
                ) : (
                  <span className="text-[12px] text-muted-foreground">未提供链接</span>
                )}
                {link.note ? (
                  <span className="text-[11px] text-muted-foreground">{link.note}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardShell>
    </div>
  );
};

/* ------------------------------ 域与凭证 ------------------------------ */

const CheckList: React.FC<{
  legend: string;
  emptyText: string;
  options: { id: string; name: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  idPrefix: string;
}> = ({ legend, emptyText, options, selected, onChange, idPrefix }) => (
  <fieldset className="space-y-1">
    <legend className="text-[12px] font-medium text-foreground">{legend}</legend>
    {options.length === 0 ? (
      <p className="text-[12px] text-muted-foreground">{emptyText}</p>
    ) : (
      <div className="grid max-h-36 gap-1 overflow-y-auto rounded-[4px] border border-border p-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer items-center gap-2 rounded-[4px] px-1 py-0.5 text-[12px] hover:bg-accent/60"
          >
            <Checkbox
              id={`${idPrefix}-${option.id}`}
              checked={selected.includes(option.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true
                    ? Array.from(new Set([...selected, option.id]))
                    : selected.filter((value) => value !== option.id),
                )
              }
              aria-label={`${legend} ${option.name}`}
            />
            <span className="truncate">{option.name}</span>
          </label>
        ))}
      </div>
    )}
  </fieldset>
);

interface CredentialFormRow {
  key: string;
  name: string;
  hint: string;
  source: CredentialSource;
}

interface DomainFormState {
  key: string;
  name: string;
  description: string;
  highRisk: boolean;
  slaHours: string;
  keywords: string;
  isActive: boolean;
  credentials: CredentialFormRow[];
  agentIds: string[];
  memberIds: string[];
}

const toDomainForm = (domain: DomainInfo | null): DomainFormState => {
  if (!domain) {
    return {
      key: '',
      name: '',
      description: '',
      highRisk: false,
      slaHours: '48',
      keywords: '',
      isActive: true,
      credentials: [],
      agentIds: [],
      memberIds: [],
    };
  }
  return {
    key: domain.key,
    name: domain.name,
    description: domain.description ?? '',
    highRisk: domain.highRisk,
    slaHours: String(domain.slaHours),
    keywords: (domain.keywords ?? []).join(', '),
    isActive: domain.isActive,
    credentials: (domain.credentials ?? []).map((credential) => ({
      key: credential.key,
      name: credential.name,
      hint: credential.hint ?? '',
      source: credential.source ?? 'manual',
    })),
    agentIds: domain.boundAgentIds ?? [],
    memberIds: domain.boundMemberIds ?? [],
  };
};

interface DomainDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: DomainInfo | null;
  agents: AgentInfo[];
  members: MemberInfo[];
}

const DomainDialog: React.FC<DomainDialogProps> = ({
  open,
  onOpenChange,
  editing,
  agents,
  members,
}) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<DomainFormState>(() => toDomainForm(editing));
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(toDomainForm(editing));
    setFormError('');
  }, [open, editing]);

  const agentOptions = useMemo(
    () => agents.map((agent) => ({ id: agent.id, name: agent.name })),
    [agents],
  );
  const memberOptions = useMemo(
    () =>
      members.map((member) => ({
        id: member.id,
        name: `${member.name}（${MEMBER_ROLE_LABELS[member.role]}）`,
      })),
    [members],
  );

  const saveMutation = useMutation({
    mutationFn: (body: SaveDomainRequest) => saveDomain(body),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['agents'] });
      queryClient.invalidateQueries({ queryKey: ['members'] });
      toast.success(editing ? '域配置已更新' : '域已创建');
      onOpenChange(false);
    },
    onError: (err: unknown) => setFormError(getErrorMessage(err, '保存域配置失败')),
  });

  const updateCredential = (
    index: number,
    field: 'key' | 'name' | 'hint' | 'source',
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      credentials: prev.credentials.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        if (field === 'key') return { ...row, key: value };
        if (field === 'name') return { ...row, name: value };
        if (field === 'hint') return { ...row, hint: value };
        return { ...row, source: toCredentialSource(value) };
      }),
    }));
  };

  const addCredential = () => {
    setForm((prev) => ({
      ...prev,
      credentials: [...prev.credentials, { key: '', name: '', hint: '', source: 'manual' }],
    }));
  };

  const removeCredential = (index: number) => {
    setForm((prev) => ({
      ...prev,
      credentials: prev.credentials.filter((_row, rowIndex) => rowIndex !== index),
    }));
  };

  const handleSubmit = () => {
    setFormError('');
    const key = form.key.trim();
    const name = form.name.trim();
    if (!key) {
      setFormError('域标识不能为空');
      return;
    }
    if (!name) {
      setFormError('域名称不能为空');
      return;
    }
    const slaHours = Number(form.slaHours);
    if (!Number.isFinite(slaHours)) {
      setFormError('SLA 小时数需为数字');
      return;
    }
    const keywords: string[] = form.keywords
      .split(/[,，]/)
      .map((keyword) => keyword.trim())
      .filter((keyword) => keyword.length > 0);
    const credentials: CredentialRequirement[] = form.credentials.map((row) => ({
      key: row.key.trim(),
      name: row.name.trim(),
      hint: row.hint.trim(),
      source: row.source,
    }));
    saveMutation.mutate({
      key,
      name,
      description: form.description.trim(),
      highRisk: form.highRisk,
      credentials,
      slaHours,
      keywords,
      agentIds: form.agentIds,
      memberIds: form.memberIds,
      isActive: form.isActive,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[96vw] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">
            {editing ? `编辑域：${editing.name}` : '新建域'}
          </DialogTitle>
          <DialogDescription>
            域配置保存后立即影响工作看板筛选、新建诉求拆链的可选域与报表域分布。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="域标识 key"
              htmlFor="domain-key"
              hint={
                editing
                  ? '域标识创建后不可修改。'
                  : '2-41 位小写字母、数字或下划线，以字母开头，例如 onboarding_flow。'
              }
            >
              <Input
                id="domain-key"
                value={form.key}
                disabled={!!editing}
                onChange={(event) => setForm((prev) => ({ ...prev, key: event.target.value }))}
                placeholder="例如 onboarding_flow"
                className="h-8 font-mono text-[12px]"
              />
            </Field>
            <Field label="域名称" htmlFor="domain-name">
              <Input
                id="domain-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="例如 入职办理"
                className="h-8 text-[13px]"
              />
            </Field>
          </div>

          <Field label="描述" htmlFor="domain-description">
            <Textarea
              id="domain-description"
              value={form.description}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, description: event.target.value }))
              }
              placeholder="说明这个域覆盖的工作范围"
              className="min-h-16 text-[13px]"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="SLA 小时数" htmlFor="domain-sla" hint="1-720 小时。">
              <Input
                id="domain-sla"
                type="number"
                inputMode="decimal"
                min={1}
                max={720}
                value={form.slaHours}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, slaHours: event.target.value }))
                }
                className="h-8 text-[13px]"
              />
            </Field>
            <Field
              label="关键词"
              htmlFor="domain-keywords"
              hint="逗号分隔，用于规则版拆链匹配该域。"
            >
              <Input
                id="domain-keywords"
                value={form.keywords}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, keywords: event.target.value }))
                }
                placeholder="入职, 工位, 门禁卡"
                className="h-8 text-[13px]"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
              <label htmlFor="domain-highrisk" className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground">
                <Switch
                  id="domain-highrisk"
                  aria-label="高风险域"
                  checked={form.highRisk}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, highRisk: checked === true }))
                  }
                />
                高风险域
              </label>
              <label htmlFor="domain-active" className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground">
                <Switch
                  id="domain-active"
                  aria-label="启用该域"
                  checked={form.isActive}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, isActive: checked === true }))
                  }
                />
                启用该域
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-foreground">凭证要求</p>
            {form.credentials.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">
                当前无需凭证；需要门禁时添加凭证要求。
              </p>
            ) : (
              <div className="space-y-2">
                {form.credentials.map((row, index) => (
                  <div
                    key={index}
                    className="grid gap-2 rounded-[4px] border border-border p-2 sm:grid-cols-[1fr_1fr_1fr_150px_auto]"
                  >
                    <Input
                      value={row.key}
                      onChange={(event) => updateCredential(index, 'key', event.target.value)}
                      placeholder="key（字母开头）"
                      aria-label={`第 ${index + 1} 项凭证 key`}
                      className="h-8 font-mono text-[12px]"
                    />
                    <Input
                      value={row.name}
                      onChange={(event) => updateCredential(index, 'name', event.target.value)}
                      placeholder="凭证名称"
                      aria-label={`第 ${index + 1} 项凭证名称`}
                      className="h-8 text-[12px]"
                    />
                    <Input
                      value={row.hint}
                      onChange={(event) => updateCredential(index, 'hint', event.target.value)}
                      placeholder="提示（可选）"
                      aria-label={`第 ${index + 1} 项凭证提示`}
                      className="h-8 text-[12px]"
                    />
                    <Select
                      value={row.source}
                      onValueChange={(value) => updateCredential(index, 'source', value)}
                    >
                      <SelectTrigger
                        className="h-8 text-[12px]"
                        aria-label={`第 ${index + 1} 项凭证来源`}
                      >
                        <SelectValue placeholder="来源" />
                      </SelectTrigger>
                      <SelectContent>
                        {CREDENTIAL_SOURCES.map((source) => (
                          <SelectItem key={source} value={source}>
                            {CREDENTIAL_SOURCE_LABELS[source]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label={`删除第 ${index + 1} 项凭证`}
                      onClick={() => removeCredential(index)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[12px]"
              onClick={addCredential}
            >
              <Plus className="h-3.5 w-3.5" />
              添加凭证要求
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CheckList
              legend="绑定智能体"
              emptyText="暂无可绑定智能体"
              options={agentOptions}
              selected={form.agentIds}
              onChange={(next) => setForm((prev) => ({ ...prev, agentIds: next }))}
              idPrefix="domain-agent"
            />
            <CheckList
              legend="绑定成员"
              emptyText="暂无可绑定成员"
              options={memberOptions}
              selected={form.memberIds}
              onChange={(next) => setForm((prev) => ({ ...prev, memberIds: next }))}
              idPrefix="domain-member"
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
            {saveMutation.isPending ? '保存中…' : '保存域配置'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const DOMAIN_PAGE_SIZE = 12;

interface DomainsSectionProps {
  domains: DomainInfo[];
  agents: AgentInfo[];
  members: MemberInfo[];
  engine: EngineSettings;
  canManage: boolean;
  isError: boolean;
  errorMessage: string;
  onRetry: () => void;
}

const DomainsSection: React.FC<DomainsSectionProps> = ({
  domains,
  agents,
  members,
  engine,
  canManage,
  isError,
  errorMessage,
  onRetry,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DomainInfo | null>(null);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    agents.forEach((agent) => map.set(agent.id, agent.name));
    return map;
  }, [agents]);

  const [page, setPage] = useState(1);
  const totalPages: number = Math.max(1, Math.ceil(domains.length / DOMAIN_PAGE_SIZE));
  const currentPage: number = Math.min(Math.max(page, 1), totalPages);
  const pagedDomains: DomainInfo[] = domains.slice(
    (currentPage - 1) * DOMAIN_PAGE_SIZE,
    currentPage * DOMAIN_PAGE_SIZE,
  );

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((member) => map.set(member.id, member.name));
    return map;
  }, [members]);

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (domain: DomainInfo) => {
    setEditing(domain);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-3">
      {!canManage ? (
        <ReadOnlyNotice text="仅管理员可修改 · 域与凭证配置为只读查看" />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-muted-foreground">
          共 <span className="tnum font-semibold text-foreground">{domains.length}</span> 个域
        </p>
        {canManage ? (
          <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            新建域
          </Button>
        ) : null}
      </div>

      {isError ? (
        <ErrorBlock message={errorMessage} onRetry={onRetry} />
      ) : domains.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="还没有配置域"
          description="新建域后，可在工作看板筛选、新建诉求拆链与报表域分布中使用。"
          action={
            canManage ? (
              <Button size="sm" className="h-8 text-[12px]" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                新建域
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
          {pagedDomains.map((domain) => {
            const boundAgents = (domain.boundAgentIds ?? [])
              .map((id) => agentNameById.get(id))
              .filter((name): name is string => typeof name === 'string' && name.length > 0);
            const boundMembers = (domain.boundMemberIds ?? [])
              .map((id) => memberNameById.get(id))
              .filter((name): name is string => typeof name === 'string' && name.length > 0);
            return (
              <article
                key={domain.key}
                className="flex flex-col gap-2 rounded-md border border-border bg-card p-3 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/50 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-[15px] font-bold text-foreground">
                        {domain.name}
                      </h3>
                      {domain.highRisk ? (
                        <span className="rounded-[3px] border border-primary/50 bg-primary/8 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                          高风险
                        </span>
                      ) : null}
                      {!domain.isActive ? (
                        <span className="rounded-[3px] border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          已停用
                        </span>
                      ) : null}
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground">{domain.key}</p>
                  </div>
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      aria-label={`编辑域 ${domain.name}`}
                      onClick={() => openEdit(domain)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>

                {domain.description ? (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {domain.description}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                  <span>
                    SLA <span className="tnum font-semibold text-foreground">{domain.slaHours}</span>{' '}
                    小时
                  </span>
                  <span title={boundAgents.length > 0 ? boundAgents.join('、') : '未绑定智能体'}>
                    智能体{' '}
                    <span className="tnum font-semibold text-foreground">
                      {(domain.boundAgentIds ?? []).length}
                    </span>
                  </span>
                  <span title={boundMembers.length > 0 ? boundMembers.join('、') : '未绑定成员'}>
                    成员{' '}
                    <span className="tnum font-semibold text-foreground">
                      {(domain.boundMemberIds ?? []).length}
                    </span>
                  </span>
                </div>

                {(domain.keywords ?? []).length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {(domain.keywords ?? []).map((keyword) => (
                      <span
                        key={keyword}
                        className="rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                      >
                        {keyword}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div>
                  <p className="mb-1 text-[11px] font-medium text-muted-foreground">凭证要求</p>
                  {(domain.credentials ?? []).length === 0 ? (
                    <p className="text-[12px] text-muted-foreground">无需凭证</p>
                  ) : (
                    <ul className="space-y-1">
                      {(domain.credentials ?? []).map((credential) => {
                        const source = credential.source ?? 'manual';
                        const sourceLabel = CREDENTIAL_SOURCE_LABELS[source];
                        const external = isExternalCredentialSource(credential.source);
                        const connected = isCredentialSourceConnected(credential.source, engine);
                        return (
                          <li
                            key={credential.key}
                            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[4px] border border-border/70 bg-secondary/40 px-2 py-1"
                          >
                            <span className="text-[12px] font-medium text-foreground">
                              {credential.name}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {credential.key}
                            </span>
                            <span className="rounded-[3px] border border-border px-1 py-0.5 text-[10px] text-muted-foreground">
                              {sourceLabel}
                            </span>
                            {external && !connected ? (
                              <span className="rounded-[3px] border border-status-warning/50 bg-status-warning/10 px-1 py-0.5 text-[10px] font-medium text-status-warning">
                                待接入
                              </span>
                            ) : null}
                            {credential.hint ? (
                              <span className="w-full text-[11px] text-muted-foreground">
                                {credential.hint}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
          </div>
          <PaginationBar
            page={currentPage}
            pageSize={DOMAIN_PAGE_SIZE}
            total={domains.length}
            onPageChange={setPage}
            itemLabel="个域"
          />
        </>
      )}

      <DomainDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        agents={agents}
        members={members}
      />
    </div>
  );
};

/* ------------------------------ 通知偏好 ------------------------------ */

const NOTIFY_FIELDS: { key: keyof NotifyPrefs; label: string; description: string }[] = [
  { key: 'onApproval', label: '待我审批', description: '有环节等待我审批时提醒。' },
  { key: 'onReject', label: '被退回', description: '我承接的环节被审批驳回或凭证退回时提醒。' },
  { key: 'onOverdue', label: 'SLA 逾期', description: '我相关的环节超过 SLA 截止时间仍未收口时提醒。' },
  { key: 'onAccept', label: '待我签收', description: '我提交的诉求交付完成、等待签收时提醒。' },
];

const buildNotifyPatch = (key: keyof NotifyPrefs, checked: boolean): Partial<NotifyPrefs> => {
  if (key === 'onApproval') return { onApproval: checked };
  if (key === 'onReject') return { onReject: checked };
  if (key === 'onOverdue') return { onOverdue: checked };
  return { onAccept: checked };
};

const NotifySection: React.FC = () => {
  const queryClient = useQueryClient();
  const [errorText, setErrorText] = useState('');

  const notifyQuery = useQuery({ queryKey: ['notify'], queryFn: getNotifyPrefs });

  const saveMutation = useMutation({
    mutationFn: (patch: Partial<NotifyPrefs>) => updateNotifyPrefs(patch),
    retry: false,
    onSuccess: () => {
      setErrorText('');
      queryClient.invalidateQueries({ queryKey: ['notify'] });
      toast.success('通知偏好已保存');
    },
    onError: (err: unknown) => {
      setErrorText(getErrorMessage(err, '保存通知偏好失败'));
      queryClient.invalidateQueries({ queryKey: ['notify'] });
    },
  });

  const prefs = notifyQuery.data;

  return (
    <CardShell className="space-y-3">
      <SectionHeading
        title="我的通知"
        hint="只影响当前账号在收件箱与提醒中的偏好，保存后立即生效。"
      />

      {notifyQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center justify-between gap-3 rounded-[4px] border border-border bg-secondary/30 px-3 py-2"
            >
              <div className="space-y-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-5 w-9 rounded-full" />
            </div>
          ))}
        </div>
      ) : notifyQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(notifyQuery.error, '加载通知偏好失败')}
          onRetry={() => notifyQuery.refetch()}
        />
      ) : !prefs ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="暂无通知偏好"
          description="当前账号还没有可配置的通知偏好。"
          action={
            <Button asChild size="sm" variant="outline">
              <Link to="/inbox">前往收件箱</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-2">
          {NOTIFY_FIELDS.map((field) => (
            <div
              key={field.key}
              className="flex items-center justify-between gap-3 rounded-[4px] border border-border bg-secondary/30 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-foreground">{field.label}</p>
                <p className="text-[11px] text-muted-foreground">{field.description}</p>
              </div>
              <Switch
                checked={prefs[field.key]}
                disabled={saveMutation.isPending}
                onCheckedChange={(checked) => {
                  setErrorText('');
                  saveMutation.mutate(buildNotifyPatch(field.key, checked === true));
                }}
                aria-label={`${field.label}通知`}
              />
            </div>
          ))}
          {errorText ? <ErrorBlock message={errorText} /> : null}
        </div>
      )}
    </CardShell>
  );
};

/* ------------------------------ 页面骨架与出口 ------------------------------ */

const SettingsSkeleton: React.FC = () => (
  <div className="space-y-3">
    <Skeleton className="h-9 w-full max-w-md" />
    <div className="space-y-3 rounded-md border border-border bg-card p-3">
      <Skeleton className="h-5 w-32" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
      <Skeleton className="h-14 w-full" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-8 w-28" />
      </div>
    </div>
  </div>
);

const SettingsPage: React.FC = () => {
  const { effectiveRole, effectivePermissions } = useRolePreview();
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: listAgents });
  const membersQuery = useQuery({ queryKey: ['members'], queryFn: listMembers });

  const canManage = (effectivePermissions ?? meQuery.data?.permissions)?.canManage ?? false;
  const role = effectiveRole ?? meQuery.data?.member.role;
  const agents: AgentInfo[] = useMemo(() => agentsQuery.data ?? [], [agentsQuery.data]);
  const members: MemberInfo[] = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const domains: DomainInfo[] = useMemo(() => domainsQuery.data ?? [], [domainsQuery.data]);

  const settings = settingsQuery.data;
  const pageLoading = settingsQuery.isLoading || meQuery.isLoading || domainsQuery.isLoading;

  if (effectiveRole === 'requester' || effectiveRole === 'engineer') {
    return (
      <div className="space-y-4">
        <PageHeader title="设置" subtitle="当前视角无权访问设置与域配置。" />
        <EmptyState
          title="当前视角不可查看设置"
          description="视角预览仅裁剪界面权限，请切换到管理员或组长视角查看可用配置。"
        />
      </div>
    );
  }

  return (
    <div className="rise space-y-4">
      <PageHeader
        title="设置"
        subtitle="引擎参数、飞书接入、域与凭证配置、个人通知偏好。"
        actions={
          role ? (
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
              当前角色：{MEMBER_ROLE_LABELS[role]}
              {canManage ? '' : ' · 仅管理员可修改'}
            </span>
          ) : null
        }
      />

      {pageLoading ? (
        <SettingsSkeleton />
      ) : settingsQuery.isError || !settings ? (
        <ErrorBlock
          message={getErrorMessage(settingsQuery.error, '加载设置失败')}
          onRetry={() => settingsQuery.refetch()}
        />
      ) : (
        <Tabs
          defaultValue={effectiveRole === 'leader' ? 'members' : 'engine'}
          className="gap-3"
        >
          <TabsList
            className={cn(
              'grid h-auto w-full gap-1 p-1',
              effectiveRole === 'leader' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-5',
            )}
          >
            {effectiveRole === 'admin' ? (
              <>
                <TabsTrigger value="engine" className="h-8 text-[13px]">
                  <SlidersHorizontal className="h-4 w-4" />
                  引擎参数
                </TabsTrigger>
                <TabsTrigger value="feishu" className="h-8 text-[13px]">
                  <Plug className="h-4 w-4" />
                  飞书接入
                </TabsTrigger>
                <TabsTrigger value="domains" className="h-8 text-[13px]">
                  <ShieldCheck className="h-4 w-4" />
                  域与凭证
                </TabsTrigger>
              </>
            ) : null}
            <TabsTrigger value="members" className="h-8 text-[13px]">
              <Users className="h-4 w-4" />
              角色与成员
            </TabsTrigger>
            <TabsTrigger value="notify" className="h-8 text-[13px]">
              <Bell className="h-4 w-4" />
              我的通知
            </TabsTrigger>
          </TabsList>

          {effectiveRole === 'admin' ? (
            <>
              <TabsContent value="engine" className="mt-0">
                <EngineSection
                  key={JSON.stringify(settings.engine)}
                  engine={settings.engine}
                  canManage={canManage}
                />
              </TabsContent>

              <TabsContent value="feishu" className="mt-0">
                <FeishuSection engine={settings.engine} feishuLinks={settings.feishuLinks} />
              </TabsContent>

              <TabsContent value="domains" className="mt-0">
                <DomainsSection
                  domains={domains}
                  agents={agents}
                  members={members}
                  engine={settings.engine}
                  canManage={canManage}
                  isError={domainsQuery.isError}
                  errorMessage={getErrorMessage(domainsQuery.error, '加载域配置失败')}
                  onRetry={() => domainsQuery.refetch()}
                />
              </TabsContent>
            </>
          ) : null}

          <TabsContent value="members" className="mt-0">
            <MembersSection />
          </TabsContent>

          <TabsContent value="notify" className="mt-0">
            <NotifySection />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export default SettingsPage;

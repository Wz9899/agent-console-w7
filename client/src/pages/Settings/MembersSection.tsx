import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Pencil, Users } from 'lucide-react';
import { useRolePreview } from '@client/src/components/console/role-preview';
import {
  MEMBER_ROLE_LABELS,
  MEMBER_ROLES,
  type DomainInfo,
  type MemberInfo,
  type MemberRole,
  type MemberUpdateRequest,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getMe,
  listDomains,
  listMembers,
  updateMember,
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
import {
  CardShell,
  DomainChip,
  ErrorBlock,
  InitialsAvatar,
  RoleBadge,
} from '@client/src/components/console/shared';

interface MemberFormState {
  role: MemberRole;
  title: string;
  capacity: string;
  domains: string[];
  authorizedActions: string;
}

const MembersSection: React.FC = () => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<MemberInfo | null>(null);
  const [form, setForm] = useState<MemberFormState | null>(null);
  const [formError, setFormError] = useState('');

  const { effectivePermissions } = useRolePreview();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const membersQuery = useQuery({ queryKey: ['members'], queryFn: listMembers });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });

  const canManage = (effectivePermissions ?? meQuery.data?.permissions)?.canManage ?? false;
  const members: MemberInfo[] = useMemo(
    () => membersQuery.data ?? [],
    [membersQuery.data],
  );
  const domains: DomainInfo[] = useMemo(
    () => domainsQuery.data ?? [],
    [domainsQuery.data],
  );
  const domainMap = useMemo(
    () => new Map(domains.map((domain) => [domain.key, domain])),
    [domains],
  );

  const mutation = useMutation({
    mutationFn: (payload: { id: string; body: MemberUpdateRequest }) =>
      updateMember(payload.id, payload.body),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success('成员角色与画像已保存');
      setEditing(null);
      setForm(null);
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, '保存成员失败'));
    },
  });

  const openEdit = (member: MemberInfo): void => {
    setEditing(member);
    setFormError('');
    setForm({
      role: member.role,
      title: member.title,
      capacity: String(member.capacity),
      domains: member.domains,
      authorizedActions: member.authorizedActions.join('\n'),
    });
  };

  const closeDialog = (open: boolean): void => {
    if (!open) {
      setEditing(null);
      setForm(null);
      setFormError('');
    }
  };

  const toggleDomain = (key: string, checked: boolean): void => {
    if (!form) return;
    setForm({
      ...form,
      domains: checked
        ? form.domains.includes(key)
          ? form.domains
          : [...form.domains, key]
        : form.domains.filter((item) => item !== key),
    });
  };

  const handleSave = (): void => {
    if (!editing || !form) return;
    const capacity = Number(form.capacity);
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 99) {
      setFormError('容量需在 1-99 之间');
      return;
    }
    setFormError('');
    mutation.mutate({
      id: editing.id,
      body: {
        role: form.role,
        title: form.title.trim(),
        capacity: Math.round(capacity),
        domains: form.domains,
        authorizedActions: form.authorizedActions
          .split(/[\n,，]/)
          .map((item) => item.trim())
          .filter(Boolean),
      },
    });
  };

  if (membersQuery.isLoading || domainsQuery.isLoading) {
    return (
      <CardShell>
        <div className="space-y-2">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-16 w-full" />
          ))}
        </div>
      </CardShell>
    );
  }

  if (membersQuery.isError) {
    return (
      <ErrorBlock
        message={getErrorMessage(membersQuery.error, '加载成员失败')}
        onRetry={() => void membersQuery.refetch()}
      />
    );
  }

  return (
    <CardShell>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[15px] font-bold text-foreground">角色与成员管理</h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            维护成员角色、所属域与授权动作；角色变更后立即影响数据范围与可执行动作。
          </p>
        </div>
        {!canManage ? (
          <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
            仅管理员可修改
          </span>
        ) : null}
      </div>

      <div className="space-y-2 md:hidden">
        {members.map((member: MemberInfo) => (
          <article
            key={member.id}
            className="space-y-2 rounded-md border border-border bg-card p-3 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <InitialsAvatar name={member.name} kind="human" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{member.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {member.title || '未填写职位'}
                  </p>
                </div>
              </div>
              <RoleBadge role={member.role} />
            </div>
            <div className="flex flex-wrap gap-1">
              {member.domains.length > 0 ? (
                member.domains.map((key: string) => (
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
            <p className="tnum text-[11px] text-muted-foreground">
              容量：{member.load}/{member.capacity}
            </p>
            <p className="break-words text-[11px] text-muted-foreground">
              授权动作：{member.authorizedActions.length > 0 ? member.authorizedActions.join('、') : '无'}
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-[12px]"
              disabled={!canManage}
              onClick={() => openEdit(member)}
            >
              <Pencil className="h-3 w-3" />
              编辑
            </Button>
          </article>
        ))}
      </div>

      <div className="kanban-scroll hidden overflow-x-auto rounded-md border border-border md:block">
        <table className="w-full min-w-[820px] border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-[11px] text-muted-foreground">
              <th scope="col" className="px-3 py-2 font-medium">成员</th>
              <th scope="col" className="px-3 py-2 font-medium">角色</th>
              <th scope="col" className="px-3 py-2 font-medium">所属域</th>
              <th scope="col" className="px-3 py-2 font-medium">容量</th>
              <th scope="col" className="px-3 py-2 font-medium">授权动作</th>
              <th scope="col" className="px-3 py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member: MemberInfo) => (
              <tr
                key={member.id}
                className="border-b border-border/70 last:border-b-0 hover:bg-accent/60"
              >
                <td className="px-3 py-2 align-middle">
                  <div className="flex items-center gap-2">
                    <InitialsAvatar name={member.name} kind="human" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{member.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {member.title || '未填写职位'}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2 align-middle">
                  <RoleBadge role={member.role} />
                </td>
                <td className="max-w-[240px] px-3 py-2 align-middle">
                  <div className="flex flex-wrap gap-1">
                    {member.domains.length > 0 ? (
                      member.domains.map((key: string) => (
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
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2 align-middle">
                  {member.load}/{member.capacity}
                </td>
                <td className="max-w-[200px] px-3 py-2 align-middle">
                  <span className="line-clamp-2 break-words text-[11px] text-muted-foreground">
                    {member.authorizedActions.length > 0
                      ? member.authorizedActions.join('、')
                      : '无'}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 align-middle">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2 text-[12px]"
                    disabled={!canManage}
                    onClick={() => openEdit(member)}
                  >
                    <Pencil className="h-3 w-3" />
                    编辑
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={editing !== null} onOpenChange={closeDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-1.5 text-base">
              <Users className="h-4 w-4" />
              编辑成员 · {editing?.name}
            </DialogTitle>
            <DialogDescription>调整角色、所属域、容量与授权动作。</DialogDescription>
          </DialogHeader>
          {form ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-foreground" htmlFor="member-role">
                    角色
                  </label>
                  <Select
                    value={form.role}
                    onValueChange={(value: string) =>
                      setForm({
                        ...form,
                        role: MEMBER_ROLES.includes(value as MemberRole)
                          ? (value as MemberRole)
                          : form.role,
                      })
                    }
                  >
                    <SelectTrigger id="member-role" className="h-8 text-[13px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEMBER_ROLES.map((role: MemberRole) => (
                        <SelectItem key={role} value={role}>
                          {MEMBER_ROLE_LABELS[role]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-foreground" htmlFor="member-capacity">
                    容量（同时承接上限）
                  </label>
                  <Input
                    id="member-capacity"
                    type="number"
                    min={1}
                    max={99}
                    value={form.capacity}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      setForm({ ...form, capacity: event.target.value })
                    }
                    className="h-8 text-[13px]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-medium text-foreground" htmlFor="member-title">
                  职位
                </label>
                <Input
                  id="member-title"
                  value={form.title}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  maxLength={100}
                  className="h-8 text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-[12px] font-medium text-foreground">所属域</span>
                <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-md border border-border bg-background/60 p-2 sm:grid-cols-2">
                  {domains.map((domain: DomainInfo) => (
                    <label
                      key={domain.key}
                      className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground"
                    >
                      <Checkbox
                        checked={form.domains.includes(domain.key)}
                        onCheckedChange={(checked) => toggleDomain(domain.key, checked === true)}
                        aria-label={`选择 ${domain.name}`}
                      />
                      <span className="truncate">{domain.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  className="text-[12px] font-medium text-foreground"
                  htmlFor="member-actions"
                >
                  授权动作（每行一项，如 approve:hal_change）
                </label>
                <Input
                  id="member-actions"
                  value={form.authorizedActions}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, authorizedActions: event.target.value })
                  }
                  placeholder="approve:xxx&#10;dispatch&#10;..."
                  className="h-16 text-[12px]"
                />
              </div>

              {formError ? <p className="text-[12px] text-status-danger">{formError}</p> : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={mutation.isPending}
              onClick={() => closeDialog(false)}
            >
              取消
            </Button>
            <Button size="sm" disabled={mutation.isPending} onClick={handleSave}>
              {mutation.isPending ? '保存中...' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardShell>
  );
};

export default MembersSection;

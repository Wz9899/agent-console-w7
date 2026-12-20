import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil } from 'lucide-react';
import {
  MEMBER_ROLES,
  MEMBER_ROLE_LABELS,
  isMemberRole,
  type DomainInfo,
  type IssueInfo,
  type MemberDetailResponse,
  type MemberRole,
  type MemberUpdateRequest,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getMe,
  getMemberDetail,
  listDomains,
  updateMember,
} from '@/api/console';
import {
  CodePlate,
  DomainChip,
  EmptyState,
  ErrorBlock,
  InitialsAvatar,
  PageHeader,
  RoleBadge,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { useRolePreview } from '@client/src/components/console/role-preview';

const ACTIONS_SPLIT_REGEX = /[,，\n]/;

function splitActions(text: string): string[] {
  return text
    .split(ACTIONS_SPLIT_REGEX)
    .map((a: string) => a.trim())
    .filter((a: string) => a !== '');
}

const DetailSkeleton: React.FC = () => (
  <div className="space-y-4">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-44 w-full" />
    <Skeleton className="h-6 w-32" />
    <div className="space-y-2">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  </div>
);

const StatCell: React.FC<{ label: string; value: string; hint?: string }> = ({
  label,
  value,
  hint,
}) => (
  <div className="rounded-md border border-border bg-card px-3 py-2">
    <p className="text-[11px] text-muted-foreground">{label}</p>
    <p className="tnum mt-0.5 text-[18px] font-semibold leading-tight text-foreground">
      {value}
    </p>
    {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
  </div>
);

const MemberDetailPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const params = useParams<{ id: string }>();
  const memberId: string = params.id ?? '';
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [role, setRole] = useState<MemberRole>('requester');
  const [title, setTitle] = useState('');
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [capacity, setCapacity] = useState('');
  const [actionsText, setActionsText] = useState('');
  const [formError, setFormError] = useState('');

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const memberQuery = useQuery({
    queryKey: ['member', memberId],
    queryFn: () => getMemberDetail(memberId),
    enabled: memberId !== '',
  });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });

  const updateMutation = useMutation({
    mutationFn: (body: MemberUpdateRequest) => updateMember(memberId, body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['member', memberId] });
      void queryClient.invalidateQueries({ queryKey: ['members'] });
      setEditOpen(false);
      setFormError('');
      toast.success('成员画像已更新');
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '保存失败');
      setFormError(message);
      toast.error(message);
    },
  });

  const canManage: boolean =
    (effectivePermissions ?? meQuery.data?.permissions)?.canManage === true;
  const domains: DomainInfo[] = domainsQuery.data ?? [];

  if (memberQuery.isLoading) {
    return <DetailSkeleton />;
  }

  if (memberQuery.isError || !memberQuery.data) {
    return (
      <div className="space-y-4">
        <PageHeader title="成员画像" />
        <ErrorBlock
          message={getErrorMessage(memberQuery.error, '加载成员画像失败')}
          onRetry={() => {
            void memberQuery.refetch();
          }}
        />
      </div>
    );
  }

  const detail: MemberDetailResponse = memberQuery.data;
  const member = detail.member;

  const openEditDialog = (): void => {
    setRole(member.role);
    setTitle(member.title);
    setSelectedDomains([...member.domains]);
    setCapacity(String(member.capacity));
    setActionsText(member.authorizedActions.join(', '));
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

  const toggleCommonAction = (action: string): void => {
    setActionsText((prev: string) => {
      const list: string[] = splitActions(prev);
      const next: string[] = list.includes(action)
        ? list.filter((a: string) => a !== action)
        : [...list, action];
      return next.join(', ');
    });
  };

  const handleSubmit = (): void => {
    setFormError('');
    const capacityText: string = capacity.trim();
    if (!/^\d+$/.test(capacityText) || Number(capacityText) < 1) {
      setFormError('容量需为正整数');
      return;
    }
    const body: MemberUpdateRequest = {
      role,
      title: title.trim(),
      domains: selectedDomains,
      capacity: Number(capacityText),
      authorizedActions: Array.from(new Set(splitActions(actionsText))),
    };
    updateMutation.mutate(body);
  };

  const activeActions: string[] = splitActions(actionsText);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/team">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            返回团队
          </Link>
        </Button>
      </div>

      <PageHeader
        title={member.name}
        subtitle={member.title || '成员画像'}
        actions={
          canManage ? (
            <Button size="sm" onClick={openEditDialog}>
              <Pencil className="h-4 w-4" aria-hidden />
              编辑画像
            </Button>
          ) : null
        }
      />

      <section className="rounded-md border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-start gap-3">
          <InitialsAvatar name={member.name} kind="human" size="lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-foreground">
                {member.name}
              </h2>
              <RoleBadge role={member.role} />
              {member.isDemo ? (
                <span className="inline-flex items-center rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning whitespace-nowrap">
                  示例画像
                </span>
              ) : null}
            </div>
            <p className="text-[13px] text-muted-foreground">{member.title || '未填写职位'}</p>
            <div className="flex flex-wrap gap-1">
              {member.domains.length > 0 ? (
                member.domains.map((key: string) => {
                  const domain: DomainInfo | undefined = domains.find(
                    (d: DomainInfo) => d.key === key,
                  );
                  return (
                    <DomainChip
                      key={key}
                      name={domain?.name ?? key}
                      highRisk={domain?.highRisk}
                    />
                  );
                })
              ) : (
                <span className="text-[11px] text-muted-foreground">未绑定域</span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatCell label="容量" value={String(member.capacity)} />
          <StatCell label="当前负荷" value={String(detail.stats.activeLoad)} />
          <StatCell label="剩余" value={String(detail.stats.remaining)} />
          <StatCell
            label="成功率"
            value={`${detail.stats.successRate}%`}
            hint={`${member.success}/${member.cases} 单`}
          />
        </div>

        <div className="mt-3 text-[12px] text-muted-foreground">
          授权动作：
          {member.authorizedActions.length > 0 ? (
            <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
              {member.authorizedActions.map((action: string) => (
                <span
                  key={action}
                  className="tnum rounded-[3px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground"
                >
                  {action}
                </span>
              ))}
            </span>
          ) : (
            <span className="ml-1">无</span>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-foreground">名下环节</h2>
          <span className="tnum text-[12px] text-muted-foreground">
            共 {detail.issues.length} 条
          </span>
        </div>
        {detail.issues.length === 0 ? (
          <EmptyState
            title="暂无关联环节"
            description="当前成员尚未承接或决策任何工单环节。"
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
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>编辑成员画像</DialogTitle>
            <DialogDescription>
              调整角色、域、容量与授权动作，保存后立即生效。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="member-role">角色</Label>
              <Select
                value={role}
                onValueChange={(v: string) => {
                  if (isMemberRole(v)) setRole(v);
                }}
              >
                <SelectTrigger id="member-role" className="w-full">
                  <SelectValue placeholder="选择角色" />
                </SelectTrigger>
                <SelectContent>
                  {MEMBER_ROLES.map((r: MemberRole) => (
                    <SelectItem key={r} value={r}>
                      {MEMBER_ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="member-title">职位</Label>
              <Input
                id="member-title"
                value={title}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
                placeholder="如：交付工程师"
              />
            </div>

            <div className="space-y-1">
              <Label>绑定域</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {domains.length === 0 ? (
                  <span className="text-[12px] text-muted-foreground">暂无可选域</span>
                ) : (
                  domains.map((d: DomainInfo) => (
                    <label
                      key={d.key}
                      htmlFor={`member-domain-${d.key}`}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2 py-1.5 text-[13px] hover:bg-accent/40"
                    >
                      <Checkbox
                        id={`member-domain-${d.key}`}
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
              <Label htmlFor="member-capacity">容量（正整数）</Label>
              <Input
                id="member-capacity"
                type="number"
                min={1}
                step={1}
                value={capacity}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCapacity(e.target.value)
                }
                placeholder="如：5"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="member-actions">授权动作（逗号分隔）</Label>
              <Input
                id="member-actions"
                value={actionsText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setActionsText(e.target.value)
                }
                placeholder="approve:patrol, approve:delivery"
              />
              {domains.length > 0 ? (
                <div className="space-y-1 pt-1">
                  <p className="text-[11px] text-muted-foreground">常用审批动作</p>
                  <div className="flex flex-wrap gap-1.5">
                    {domains.map((d: DomainInfo) => {
                      const action: string = `approve:${d.key}`;
                      return (
                        <label
                          key={action}
                          htmlFor={`member-action-${d.key}`}
                          className="flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-border bg-secondary px-2 py-1 text-[12px]"
                        >
                          <Checkbox
                            id={`member-action-${d.key}`}
                            checked={activeActions.includes(action)}
                            onCheckedChange={() => toggleCommonAction(action)}
                          />
                          <span className="tnum">approve:{d.key}</span>
                          <span className="text-muted-foreground">（{d.name}）</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {formError ? <ErrorBlock message={formError} /> : null}
          </div>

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

export default MemberDetailPage;

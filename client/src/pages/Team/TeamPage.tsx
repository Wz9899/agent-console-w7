import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bot, Search, Users } from 'lucide-react';
import {
  MEMBER_ROLE_LABELS,
  type AgentInfo,
  type DomainInfo,
  type MemberInfo,
} from '@shared/api.interface';
import { getErrorMessage, getMe, listAgents, listDomains, listMembers } from '@/api/console';
import {
  AgentStatusBadge,
  DomainChip,
  EmptyState,
  ErrorBlock,
  InitialsAvatar,
  PageHeader,
  RoleBadge,
} from '@/components/console/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { PaginationBar } from '@/components/console/PaginationBar';

type TeamKind = 'all' | 'member' | 'agent';

interface TeamRow {
  kind: 'member' | 'agent';
  id: string;
  name: string;
  subtitle: string;
  domains: string[];
  roleOrStatus: React.ReactNode;
  loadText: string;
  metricText: string;
  metricTone: 'normal' | 'danger' | 'success';
  isDemo: boolean;
  to: string;
}

const DemoTag: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-status-warning">
    示例画像
  </span>
);

function successRateOf(member: MemberInfo): number {
  if (member.cases <= 0) return 0;
  return Math.round((member.success / member.cases) * 1000) / 10;
}

const SKELETON_KEYS: number[] = [0, 1, 2, 3, 4, 5];

const TeamSkeleton: React.FC = () => (
  <div className="space-y-4">
    <Skeleton className="h-9 w-56" />
    <Skeleton className="h-9 w-full sm:w-96" />
    <div className="space-y-2">
      {SKELETON_KEYS.map((index: number) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  </div>
);

const TEAM_PAGE_SIZE = 10;

const TeamPage: React.FC = () => {
  const { effectiveRole } = useRolePreview();
  const [page, setPage] = useState(1);
  const [kindFilter, setKindFilter] = useState<TeamKind>('all');
  const [keyword, setKeyword] = useState('');
  const [domainKey, setDomainKey] = useState('all');

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const membersQuery = useQuery({ queryKey: ['members'], queryFn: listMembers });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: listAgents });
  const domainsQuery = useQuery({ queryKey: ['domains'], queryFn: listDomains });

  const domainMap: Map<string, DomainInfo> = useMemo(
    () => new Map((domainsQuery.data ?? []).map((d: DomainInfo) => [d.key, d])),
    [domainsQuery.data],
  );

  const normalizedKeyword: string = keyword.trim().toLowerCase();

  const allRows: TeamRow[] = useMemo(() => {
    const members: MemberInfo[] = membersQuery.data ?? [];
    const agents: AgentInfo[] = agentsQuery.data ?? [];
    const memberRows: TeamRow[] = members.map((member: MemberInfo) => ({
      kind: 'member' as const,
      id: member.id,
      name: member.name,
      subtitle: member.title || '未填写职位',
      domains: member.domains,
      roleOrStatus: <RoleBadge role={member.role} />,
      loadText: `${member.load}/${member.capacity}`,
      metricText: `成功率 ${successRateOf(member)}%`,
      metricTone: 'normal' as const,
      isDemo: member.isDemo,
      to: `/team/member/${member.id}`,
    }));
    const agentRows: TeamRow[] = agents.map((agent: AgentInfo) => {
      const passedCount = agent.hardGateChecks.filter((check) => check.passed).length;
      return {
        kind: 'agent' as const,
        id: agent.id,
        name: agent.name,
        subtitle: `维护人：${agent.maintainer || '—'}`,
        domains: agent.domains,
        roleOrStatus: <AgentStatusBadge status={agent.status} />,
        loadText:
          agent.admissionScore === null ? '准入分 —' : `准入分 ${agent.admissionScore}`,
        metricText: agent.hardGatePassed
          ? `硬闸 ${passedCount}/3 通过`
          : `硬闸 ${passedCount}/3 未通过`,
        metricTone: agent.hardGatePassed ? ('success' as const) : ('danger' as const),
        isDemo: false,
        to: `/team/agent/${agent.id}`,
      };
    });
    return [...memberRows, ...agentRows];
  }, [membersQuery.data, agentsQuery.data]);

  const filteredRows: TeamRow[] = useMemo(() => {
    return allRows.filter((row: TeamRow) => {
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (domainKey !== 'all' && !row.domains.includes(domainKey)) return false;
      if (!normalizedKeyword) return true;
      const haystack = [
        row.name,
        row.subtitle,
        ...row.domains,
        ...row.domains.map((key: string) => domainMap.get(key)?.name ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedKeyword);
    });
  }, [allRows, kindFilter, domainKey, normalizedKeyword, domainMap]);

  useEffect(() => {
    setPage(1);
  }, [kindFilter, domainKey, normalizedKeyword]);

  const paginatedRows: TeamRow[] = useMemo(() => {
    const start = (Math.max(page, 1) - 1) * TEAM_PAGE_SIZE;
    return filteredRows.slice(start, start + TEAM_PAGE_SIZE);
  }, [filteredRows, page]);

  const errorMessage: string = membersQuery.error
    ? getErrorMessage(membersQuery.error, '加载成员失败')
    : agentsQuery.error
      ? getErrorMessage(agentsQuery.error, '加载智能体失败')
      : domainsQuery.error
        ? getErrorMessage(domainsQuery.error, '加载域配置失败')
        : '';

  const isLoading: boolean =
    membersQuery.isLoading || agentsQuery.isLoading || domainsQuery.isLoading;

  const handleRetry = (): void => {
    void membersQuery.refetch();
    void agentsQuery.refetch();
    void domainsQuery.refetch();
  };

  const clearFilters = (): void => {
    setKeyword('');
    setDomainKey('all');
    setKindFilter('all');
  };

  if (isLoading) {
    return <TeamSkeleton />;
  }

  const currentRoleLabel: string = effectiveRole
    ? MEMBER_ROLE_LABELS[effectiveRole]
    : meQuery.data
      ? MEMBER_ROLE_LABELS[meQuery.data.permissions.role]
      : '';
  const hasFilters: boolean =
    keyword.trim() !== '' || domainKey !== 'all' || kindFilter !== 'all';

  return (
    <div className="space-y-4">
      <PageHeader
        title="团队"
        subtitle={
          currentRoleLabel
            ? `成员与智能体统一列表 · 当前身份：${currentRoleLabel}`
            : '成员与智能体统一列表'
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/agents">能力目录</Link>
          </Button>
        }
      />

      {errorMessage ? (
        <ErrorBlock message={errorMessage} onRetry={handleRetry} />
      ) : (
        <>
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
                placeholder="搜索姓名 / 智能体 / 域"
                className="pl-8"
                aria-label="搜索团队"
              />
            </div>
            <Select
              value={kindFilter}
              onValueChange={(value: string) =>
                setKindFilter(value === 'member' || value === 'agent' ? value : 'all')
              }
            >
              <SelectTrigger className="w-[136px]" aria-label="按类型筛选">
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                <SelectItem value="member">人类成员</SelectItem>
                <SelectItem value="agent">智能体</SelectItem>
              </SelectContent>
            </Select>
            <Select value={domainKey} onValueChange={(v: string) => setDomainKey(v)}>
              <SelectTrigger className="w-[168px]" aria-label="按域筛选">
                <SelectValue placeholder="全部域" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部域</SelectItem>
                {(domainsQuery.data ?? []).map((d: DomainInfo) => (
                  <SelectItem key={d.key} value={d.key}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tnum text-[12px] text-muted-foreground">
              共 {filteredRows.length} 条
            </span>
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                清空筛选
              </Button>
            ) : null}
          </div>

          {filteredRows.length === 0 ? (
            <EmptyState
              title="没有匹配的成员或智能体"
              description="换个关键词、类型或域再试，也可以到能力目录登记新智能体。"
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    清空筛选
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/agents">前往能力目录</Link>
                  </Button>
                )
              }
            />
          ) : (
            <>
              <div className="space-y-2 md:hidden">
                {paginatedRows.map((row: TeamRow) => (
                  <article
                    key={`${row.kind}-${row.id}`}
                    className="space-y-2 rounded-md border border-border bg-card p-3 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <InitialsAvatar
                          name={row.name}
                          kind={row.kind === 'member' ? 'human' : 'agent'}
                        />
                        <div className="min-w-0">
                          <Link
                            to={row.to}
                            className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {row.name}
                          </Link>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {row.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px]">{row.roleOrStatus}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {row.domains.length > 0 ? (
                        row.domains.map((key: string) => (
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
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="tnum">{row.loadText}</span>
                      <span
                        className={cn(
                          'tnum',
                          row.metricTone === 'danger'
                            ? 'text-status-danger'
                            : row.metricTone === 'success'
                              ? 'text-status-success'
                              : 'text-foreground',
                        )}
                      >
                        {row.metricText}
                      </span>
                    </div>
                    <Link
                      to={row.to}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] text-foreground"
                    >
                      查看档案
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </article>
                ))}
              </div>

              <div className="kanban-scroll hidden overflow-x-auto rounded-md border border-border bg-card shadow-xs md:block">
                <table className="w-full min-w-[920px] border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left text-[11px] text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">类型</th>
                    <th scope="col" className="px-3 py-2 font-medium">名称</th>
                    <th scope="col" className="px-3 py-2 font-medium">角色 / 状态</th>
                    <th scope="col" className="px-3 py-2 font-medium">绑定域</th>
                    <th scope="col" className="px-3 py-2 font-medium">负荷 / 准入分</th>
                    <th scope="col" className="px-3 py-2 font-medium">成功率 / 硬闸</th>
                    <th scope="col" className="px-3 py-2 font-medium">档案</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((row: TeamRow) => (
                    <tr
                      key={`${row.kind}-${row.id}`}
                      className="border-b border-border/70 transition-colors last:border-b-0 hover:bg-accent/60"
                    >
                      <td className="whitespace-nowrap px-3 py-2 align-middle">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
                            row.kind === 'member'
                              ? 'border-border bg-secondary text-secondary-foreground'
                              : 'border-status-info/40 bg-status-info/10 text-status-info',
                          )}
                        >
                          {row.kind === 'member' ? (
                            <Users className="h-3 w-3" />
                          ) : (
                            <Bot className="h-3 w-3" />
                          )}
                          {row.kind === 'member' ? '成员' : '智能体'}
                        </span>
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <div className="flex items-center gap-2">
                          <InitialsAvatar name={row.name} kind={row.kind === 'member' ? 'human' : 'agent'} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to={row.to}
                                className="truncate font-medium text-foreground hover:text-primary hover:underline"
                              >
                                {row.name}
                              </Link>
                              {row.isDemo ? <DemoTag /> : null}
                            </div>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {row.subtitle}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle">
                        {row.roleOrStatus}
                      </td>
                      <td className="max-w-[240px] px-3 py-2 align-middle">
                        <div className="flex flex-wrap gap-1">
                          {row.domains.length > 0 ? (
                            row.domains.map((key: string) => (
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
                        {row.loadText}
                      </td>
                      <td
                        className={cn(
                          'tnum whitespace-nowrap px-3 py-2 align-middle',
                          row.metricTone === 'danger'
                            ? 'text-status-danger'
                            : row.metricTone === 'success'
                              ? 'text-status-success'
                              : 'text-foreground',
                        )}
                      >
                        {row.metricText}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle">
                        <Link
                          to={row.to}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent"
                        >
                          查看档案
                          <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
              <PaginationBar
                page={page}
                pageSize={TEAM_PAGE_SIZE}
                total={filteredRows.length}
                onPageChange={setPage}
                itemLabel="条记录"
              />
            </>
          )}
        </>
      )}
    </div>
  );
};

export default TeamPage;

import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SearchX } from 'lucide-react';
import type {
  ConsolePermissions,
  DomainInfo,
  IssueDetailResponse,
  IssueInfo,
  MeResponse,
  MemberInfo,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getIssueDetail,
  getMe,
  listDomains,
  listMembers,
} from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { EmptyState, ErrorBlock } from '@client/src/components/console/shared';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { IssueHeader } from './IssueHeader';
import { IssueDependencies } from './IssueDependencies';
import { AssignPanel } from './AssignPanel';
import { CredentialGateSection } from './CredentialGateSection';
import { CredentialSubmitPanel } from './CredentialSubmitPanel';
import { AgentRunPanel } from './AgentRunPanel';
import { AcceptancePanel } from './AcceptancePanel';
import { EditIssueDialog } from './EditIssueDialog';
import { ApprovalPanel } from './ApprovalPanel';
import { IssueTimeline, LinkedSkillsPanel } from './IssueTimeline';

interface ErrorWithResponse {
  response?: { status?: number };
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const maybe: ErrorWithResponse = error as ErrorWithResponse;
  return maybe.response?.status;
}

const IssueDetailSkeleton: React.FC = () => (
  <div className="space-y-4" aria-busy="true">
    <Skeleton className="h-5 w-56" />
    <div className="rounded-md border border-border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-3 h-7 w-2/3" />
      <Skeleton className="mt-2 h-4 w-full max-w-xl" />
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
    <div className="rounded-md border border-border bg-card p-3 shadow-xs">
      <Skeleton className="h-4 w-28" />
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
    <div className="rounded-md border border-border bg-card p-3 shadow-xs">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-3 h-16 w-full" />
      <Skeleton className="mt-2 h-16 w-full" />
    </div>
    <Skeleton className="h-28 w-full" />
    <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  </div>
);

const NotFoundView: React.FC = () => (
  <EmptyState
    title="环节不存在"
    description="该环节可能已被移除，或链接有误。"
    icon={<SearchX className="h-5 w-5" />}
    action={
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button asChild size="sm">
          <Link to="/work">去工作看板</Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/inbox">回收件箱</Link>
        </Button>
      </div>
    }
  />
);

const IssueDetailPage: React.FC = () => {
  const params = useParams<{ id: string }>();
  const issueId: string = params.id ?? '';
  const { effectivePermissions } = useRolePreview();
  const [editOpen, setEditOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['issue', issueId],
    queryFn: () => getIssueDetail(issueId),
    enabled: issueId !== '',
  });
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const domainsQuery = useQuery({
    queryKey: ['domains'],
    queryFn: listDomains,
    enabled: issueId !== '',
  });
  const membersQuery = useQuery({
    queryKey: ['members'],
    queryFn: listMembers,
    enabled: issueId !== '',
  });

  if (issueId === '') return <NotFoundView />;
  if (detailQuery.isLoading || meQuery.isLoading) return <IssueDetailSkeleton />;

  if (detailQuery.isError) {
    if (getErrorStatus(detailQuery.error) === 404) return <NotFoundView />;
    return (
      <ErrorBlock
        message={getErrorMessage(detailQuery.error, '加载环节详情失败')}
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }

  const detail: IssueDetailResponse | undefined = detailQuery.data;
  if (!detail) {
    return (
      <ErrorBlock
        message="加载环节详情失败"
        onRetry={() => {
          void detailQuery.refetch();
        }}
      />
    );
  }

  const issue: IssueInfo = detail.issue;
  const me: MeResponse | undefined = meQuery.data;
  const domains: DomainInfo[] = domainsQuery.data ?? [];
  const members: MemberInfo[] = membersQuery.data ?? [];
  const domain: DomainInfo | undefined = domains.find(
    (item: DomainInfo) => item.key === issue.domainKey,
  );
  const highRisk: boolean = domain?.highRisk ?? false;
  const deciderName: string = issue.deciderMemberId
    ? members.find((item: MemberInfo) => item.id === issue.deciderMemberId)?.name ?? ''
    : '';

  const permissions: ConsolePermissions = effectivePermissions ?? detail.permissions;
  const canDispatch: boolean =
    permissions.canDispatch ||
    permissions.role === 'admin' ||
    permissions.role === 'leader' ||
    permissions.role === 'requester';
  const canEditCredentials: boolean =
    permissions.canDispatch || permissions.role === 'admin' || permissions.role === 'requester';
  const canEditIssue: boolean = permissions.role === 'admin' || permissions.role === 'leader';
  const isAdmin: boolean = permissions.role === 'admin';
  const memberId: string = me?.member.id ?? '';
  const isAssignee: boolean =
    memberId !== '' &&
    (memberId === issue.assigneeMemberId || memberId === issue.deciderMemberId);
  const isAgentTask: boolean = issue.assigneeType === 'agent';
  const canSubmitRole: boolean =
    permissions.role === 'admin' ||
    isAssignee ||
    (isAgentTask && (permissions.canDispatch || permissions.role === 'leader'));

  return (
    <div className="space-y-4">
      <IssueHeader
        issue={issue}
        highRisk={highRisk}
        upstream={detail.upstream}
        deciderName={deciderName}
        canEdit={canEditIssue}
        onEdit={() => setEditOpen(true)}
      />
      <EditIssueDialog issue={issue} open={editOpen} onOpenChange={setEditOpen} />

      {meQuery.isError ? (
        <ErrorBlock
          message={getErrorMessage(meQuery.error, '加载当前用户信息失败')}
          onRetry={() => {
            void meQuery.refetch();
          }}
        />
      ) : null}

      <IssueDependencies upstream={detail.upstream} downstream={detail.downstream} />

      <AssignPanel
        issue={issue}
        canDispatch={canDispatch}
        isAdmin={isAdmin}
        members={members}
        membersLoading={membersQuery.isLoading}
      />

      <CredentialGateSection
        issue={issue}
        domain={domain}
        canEdit={canEditCredentials}
      />

      <AcceptancePanel issue={issue} canAccept={permissions.role === 'admin' || permissions.role === 'leader'} />

      <AgentRunPanel issue={issue} canRun={canSubmitRole} />

      <CredentialSubmitPanel issue={issue} canSubmitRole={canSubmitRole} />

      <ApprovalPanel
        issue={issue}
        approvals={detail.approvals}
        canApprove={permissions.canApprove}
        role={permissions.role}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <IssueTimeline activities={detail.activities} />
        <LinkedSkillsPanel skills={detail.linkedSkills} />
      </div>
    </div>
  );
};

export default IssueDetailPage;

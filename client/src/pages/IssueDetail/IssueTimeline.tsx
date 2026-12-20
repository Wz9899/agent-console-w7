import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, History } from 'lucide-react';
import type { ActivityInfo, SkillInfo } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { fmtDateTime } from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import { Panel } from './Panel';

export interface IssueTimelineProps {
  activities: ActivityInfo[];
}

type ActorType = ActivityInfo['actorType'];

const ACTION_LABELS: Record<string, string> = {
  chain_created: '创建任务链',
  chain_accepted: '签收成品',
  chain_rework: '返工',
  chain_delivered: '生成成品',
  issue_unblocked: '解锁环节',
  issue_assigned: '指派承接方',
  issue_reassigned: '改派承接方',
  issue_cross_domain_assigned: '跨域指派',
  issue_updated: '编辑环节',
  issue_domain_changed: '变更环节域',
  issue_credentials_updated: '更新凭证要求',
  issue_credential_disabled: '停用继承凭证',
  issue_credential_enabled: '启用继承凭证',
  issue_rejected: '凭证退回',
  issue_submitted: '提交审批',
  issue_done: '环节收口',
  issue_handoff: '状态交接',
  issue_approval_passed: '审批通过',
  issue_approval_rejected: '审批驳回',
  issue_reset: '退回待分派',
};

const ACTOR_LABELS: Record<ActorType, string> = {
  human: '人工',
  agent: '智能体',
  system: '系统',
};

const ACTOR_DOT: Record<ActorType, string> = {
  human: 'bg-primary',
  agent: 'bg-foreground',
  system: 'bg-muted-foreground',
};

export const IssueTimeline: React.FC<IssueTimelineProps> = ({ activities }) => (
  <Panel title="操作回放" icon={<History className="h-4 w-4" />}>
    {activities.length === 0 ? (
      <p className="text-[13px] text-muted-foreground">暂无操作记录。</p>
    ) : (
      <ol className="space-y-0">
        {activities.map((activity: ActivityInfo) => (
          <li
            key={activity.id}
            className="relative border-l border-border pb-3 pl-4 last:pb-0"
          >
            <span
              className={cn(
                'absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border border-card',
                ACTOR_DOT[activity.actorType],
              )}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="text-[13px] font-medium text-foreground">
                  {activity.actorName || '系统'}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {ACTOR_LABELS[activity.actorType] ?? activity.actorType}
                </span>
                <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-foreground">
                  {ACTION_LABELS[activity.action] ?? activity.action}
                </span>
              </div>
              <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                {fmtDateTime(activity.createdAt)}
              </span>
            </div>
            {activity.detail ? (
              <p className="mt-1 break-words text-[13px] text-muted-foreground">
                {activity.detail}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    )}
  </Panel>
);

export interface LinkedSkillsPanelProps {
  skills: SkillInfo[];
}

export const LinkedSkillsPanel: React.FC<LinkedSkillsPanelProps> = ({ skills }) => (
  <Panel
    title="关联技能"
    icon={<BookOpen className="h-4 w-4" />}
    extra={
      skills.length > 0 ? (
        <Button asChild size="sm" variant="outline">
          <Link to="/skills">技能库</Link>
        </Button>
      ) : null
    }
  >
    {skills.length === 0 ? (
      <p className="text-[13px] text-muted-foreground">该域暂无关联技能。</p>
    ) : (
      <ul className="space-y-2">
        {skills.map((skill: SkillInfo) => (
          <li key={skill.id} className="rounded-md border border-border bg-background/50 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="break-words text-[13px] font-medium text-foreground">
                {skill.name}
              </span>
              <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                v{skill.version} · 引用 {skill.refCount} 次
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{skill.domainKey}</p>
            {skill.description ? (
              <p className="mt-1 break-words text-[12px] text-muted-foreground">
                {skill.description}
              </p>
            ) : null}
            <p className="tnum mt-1 text-[11px] text-muted-foreground">
              关联 {skill.agentIds.length} 个智能体
            </p>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

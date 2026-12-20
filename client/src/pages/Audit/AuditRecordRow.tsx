import React from 'react';
import { Link } from 'react-router-dom';
import { AtSign, ChevronDown, ChevronUp } from 'lucide-react';
import type { ActivityInfo } from '@shared/api.interface';
import { fmtDateTime, fmtRelative } from '@client/src/components/console/shared';
import { Button } from '@client/src/components/ui/button';
import { cn } from '@/lib/utils';

type ActorType = ActivityInfo['actorType'];

const ACTION_LABELS: Record<string, string> = {
  issue_assigned: '环节已指派',
  issue_reassigned: '环节已改派',
  issue_cross_domain_assigned: '跨域指派',
  issue_updated: '环节已编辑',
  issue_domain_changed: '环节域已变更',
  issue_credentials_updated: '凭证要求已更新',
  issue_credential_disabled: '继承凭证已停用',
  issue_credential_enabled: '继承凭证已启用',
  issue_submitted: '凭证已提交',
  issue_done: '环节已收口',
  issue_rejected: '环节被退回',
  issue_approval_pending: '进入待审批',
  issue_approval_approved: '审批通过',
  issue_approval_rejected: '审批拒绝',
  issue_unblocked: '前置已解除',
  issue_handoff: '自动交接',
  issue_rework: '要求返工',
  issue_cancelled: '环节作废',
  chain_created: '任务链已创建',
  chain_delivered: '任务链已交付',
  chain_accepted: '任务链已签收',
  chain_rework: '任务链已退回',
  issue_reset: '环节已重置',
};

interface ActorTypeMeta {
  label: string;
  badgeClass: string;
}

const ACTOR_TYPE_META: Record<ActorType, ActorTypeMeta> = {
  human: { label: '人工', badgeClass: 'border-border bg-secondary text-secondary-foreground' },
  agent: {
    label: '智能体',
    badgeClass: 'border-status-info/40 bg-status-info/10 text-status-info',
  },
  system: { label: '系统', badgeClass: 'border-border bg-muted text-muted-foreground' },
};

export const getActionLabel = (action: string): string => ACTION_LABELS[action] ?? action;

interface AuditCandidate {
  kind: string;
  id?: string;
  name: string;
  total: number;
  capability: number;
  success: number;
  capacity: number;
  eligible: boolean;
  recommendedAction: string;
  blockers: string[];
  reason: string;
}

interface AuditChosen {
  kind: string;
  name: string;
  total: number;
  capability: number;
  success: number;
  capacity: number;
  reason: string;
}

interface AuditRoutingMeta {
  chosen: AuditChosen | null;
  candidates: AuditCandidate[];
}

const ACTION_RECOMMEND_LABELS: Record<string, string> = {
  direct: '可直接承接',
  hybrid: '人机协同',
  none: '不可派',
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function parseChosenName(detail: string): string {
  const hit = /(?:指派给|交接给)\s*(.+?)（/.exec(detail);
  return hit ? hit[1].trim() : '本次指派';
}

function parseRoutingMeta(meta: unknown, detail: string): AuditRoutingMeta | null {
  const root = asRecord(meta);
  if (!root) return null;
  const rawCandidates = Array.isArray(root.candidates) ? root.candidates : [];
  const candidates: AuditCandidate[] = rawCandidates
    .map((item: unknown): AuditCandidate | null => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        kind: typeof row.kind === 'string' ? row.kind : '',
        id: typeof row.id === 'string' ? row.id : undefined,
        name: typeof row.name === 'string' ? row.name : '—',
        total: asNumber(row.total),
        capability: asNumber(row.capability),
        success: asNumber(row.success),
        capacity: asNumber(row.capacity),
        eligible: row.eligible === true,
        recommendedAction:
          typeof row.recommendedAction === 'string' ? row.recommendedAction : 'none',
        blockers: Array.isArray(row.blockers)
          ? row.blockers.filter((b: unknown): b is string => typeof b === 'string')
          : [],
        reason: typeof row.reason === 'string' ? row.reason : '',
      };
    })
    .filter((item: AuditCandidate | null): item is AuditCandidate => item !== null);
  const chosenRow = asRecord(root.chosen);
  const scoreRow = asRecord(root.score);
  const chosenSource = chosenRow ?? scoreRow;
  const chosen: AuditChosen | null = chosenSource
    ? {
        kind:
          typeof chosenSource.kind === 'string'
            ? chosenSource.kind
            : typeof root.assigneeType === 'string'
              ? root.assigneeType
              : '',
        name:
          typeof chosenSource.name === 'string'
            ? chosenSource.name
            : parseChosenName(detail),
        total: asNumber(chosenSource.total),
        capability: asNumber(chosenSource.capability),
        success: asNumber(chosenSource.success),
        capacity: asNumber(chosenSource.capacity),
        reason: typeof chosenSource.reason === 'string' ? chosenSource.reason : '',
      }
    : null;
  if (candidates.length === 0 && !chosen) return null;
  return { chosen, candidates };
}

const LINK_CLASS =
  'inline-flex h-7 items-center rounded-md border border-border px-2 text-[12px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent';

export const AuditRecordRow: React.FC<{
  record: ActivityInfo;
  expanded: boolean;
  onToggle: (id: string) => void;
}> = ({ record, expanded, onToggle }) => {
  const actorMeta = ACTOR_TYPE_META[record.actorType];
  const actionLabel = getActionLabel(record.action);
  return (
    <article className="rounded-md border border-border bg-card shadow-xs transition-colors hover:bg-accent/40">
      <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-start sm:gap-3">
        <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground sm:w-28 sm:flex-col sm:items-start sm:gap-0.5">
          <span className="tnum text-[12px] font-medium text-foreground">
            {fmtDateTime(record.createdAt)}
          </span>
          <span className="tnum">{fmtRelative(record.createdAt)}</span>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {actionLabel}
            </span>
            <span className="text-[13px] font-medium text-foreground">{record.actorName}</span>
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]',
                actorMeta.badgeClass,
              )}
            >
              {actorMeta.label}
            </span>
          </div>
          <p
            className={cn(
              'break-words text-[13px] text-muted-foreground',
              expanded ? 'whitespace-pre-wrap' : 'line-clamp-1',
            )}
          >
            {record.detail || '无补充说明'}
          </p>
          {record.mentions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-muted-foreground">提及</span>
              {record.mentions.map((mention: string) => (
                <span
                  key={mention}
                  className="inline-flex items-center gap-0.5 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground"
                >
                  <AtSign className="h-3 w-3" />
                  {mention}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {record.chainId ? (
            <Link to={`/chains/${record.chainId}`} className={LINK_CLASS}>
              查看链
            </Link>
          ) : null}
          {record.issueId ? (
            <Link to={`/issues/${record.issueId}`} className={LINK_CLASS}>
              查看环节
            </Link>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-[12px]"
            aria-expanded={expanded}
            aria-label={expanded ? '收起记录详情' : '展开记录详情'}
            onClick={() => onToggle(record.id)}
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            {expanded ? '收起' : '展开'}
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="mx-3 mb-3 space-y-1.5 rounded-md border border-border bg-background/70 p-2.5 text-[12px]">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            <span>
              动作：<span className="text-foreground">{actionLabel}</span>
            </span>
            <span>
              动作标识：<span className="tnum text-foreground">{record.action}</span>
            </span>
            <span>
              操作人：<span className="text-foreground">{record.actorName}</span>（
              {actorMeta.label}）
            </span>
            <span>
              时间：<span className="tnum text-foreground">{fmtDateTime(record.createdAt)}</span>
            </span>
          </div>
          <p className="break-words whitespace-pre-wrap text-foreground">
            {record.detail || '无补充说明'}
          </p>
          {record.mentions.length > 0 ? (
            <p className="break-words text-muted-foreground">
              提及：<span className="tnum text-foreground">{record.mentions.join('、')}</span>
            </p>
          ) : (
            <p className="text-muted-foreground">无提及</p>
          )}
          {(() => {
            const routing = parseRoutingMeta(record.meta, record.detail);
            if (!routing) {
              return (
                <p className="text-[11px] text-muted-foreground">该记录不涉及路由打分</p>
              );
            }
            return (
              <div className="space-y-2 rounded-md border border-border bg-card p-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-foreground">
                    路由候选集与得分明细
                  </span>
                  {routing.candidates.length > 0 ? (
                    <span className="tnum text-[11px] text-muted-foreground">
                      共 {routing.candidates.length} 个候选
                    </span>
                  ) : null}
                </div>
                {routing.chosen ? (
                  <div className="space-y-1">
                    <p className="tnum break-words text-[12px] text-foreground">
                      最终指派：{routing.chosen.name} · 总分 {routing.chosen.total}（能力{' '}
                      {routing.chosen.capability} / 成功率 {routing.chosen.success} / 余量{' '}
                      {routing.chosen.capacity}）
                    </p>
                    {routing.chosen.reason ? (
                      <p className="break-words text-[11px] text-muted-foreground">
                        选择理由：
                        <span className="text-foreground">{routing.chosen.reason}</span>
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {routing.candidates.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    历史记录仅保存得分，未保存候选集
                  </p>
                ) : (
                  <>
                    <div className="space-y-2 md:hidden">
                      {routing.candidates.map((candidate: AuditCandidate) => {
                        const isChosen =
                          routing.chosen !== null && candidate.name === routing.chosen.name;
                        return (
                          <div
                            key={`${candidate.kind}-${candidate.id ?? candidate.name}`}
                            className={cn(
                              'space-y-1 rounded border border-border bg-background/60 p-2',
                              isChosen && 'border-l-2 border-l-primary bg-primary/5',
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-[12px] font-medium text-foreground">
                                {candidate.name}
                                {isChosen ? (
                                  <span className="ml-1 text-[10px] text-primary">已指派</span>
                                ) : null}
                              </span>
                              <span className="tnum text-[11px] font-semibold text-foreground">
                                总分 {candidate.total}
                              </span>
                            </div>
                            <p className="tnum text-[11px] text-muted-foreground">
                              {candidate.kind === 'agent' ? '智能体' : '成员'} · 能力{' '}
                              {candidate.capability} / 成功率 {candidate.success} / 余量{' '}
                              {candidate.capacity}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {candidate.eligible
                                ? ACTION_RECOMMEND_LABELS[candidate.recommendedAction] ??
                                  candidate.recommendedAction
                                : candidate.blockers.length > 0
                                  ? `不可派：${candidate.blockers.join('；')}`
                                  : '不可派'}
                            </p>
                            {candidate.reason ? (
                              <p className="break-words text-[11px] text-muted-foreground">
                                {candidate.reason}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[640px] border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th scope="col" className="px-2 py-1 font-medium">候选</th>
                          <th scope="col" className="px-2 py-1 font-medium">类型</th>
                          <th scope="col" className="px-2 py-1 font-medium">能力</th>
                          <th scope="col" className="px-2 py-1 font-medium">成功率</th>
                          <th scope="col" className="px-2 py-1 font-medium">余量</th>
                          <th scope="col" className="px-2 py-1 font-medium">总分</th>
                          <th scope="col" className="px-2 py-1 font-medium">判定</th>
                          <th scope="col" className="px-2 py-1 font-medium">说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {routing.candidates.map((candidate: AuditCandidate) => {
                          const isChosen =
                            routing.chosen !== null && candidate.name === routing.chosen.name;
                          return (
                            <tr
                              key={`${candidate.kind}-${candidate.id ?? candidate.name}`}
                              className={
                                isChosen
                                  ? 'border-b border-border/60 border-l-2 border-l-primary bg-primary/5 last:border-b-0'
                                  : 'border-b border-border/60 last:border-b-0'
                              }
                            >
                              <td className="px-2 py-1 align-top font-medium text-foreground">
                                {candidate.name}
                                {isChosen ? (
                                  <span className="ml-1 text-[10px] text-primary">已指派</span>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 align-top">
                                {candidate.kind === 'agent' ? '智能体' : '成员'}
                              </td>
                              <td className="tnum px-2 py-1 align-top">{candidate.capability}</td>
                              <td className="tnum px-2 py-1 align-top">{candidate.success}</td>
                              <td className="tnum px-2 py-1 align-top">{candidate.capacity}</td>
                              <td className="tnum px-2 py-1 align-top font-semibold text-foreground">
                                {candidate.total}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 align-top">
                                {candidate.eligible
                                  ? ACTION_RECOMMEND_LABELS[candidate.recommendedAction] ??
                                    candidate.recommendedAction
                                  : candidate.blockers.length > 0
                                    ? `不可派：${candidate.blockers.join('；')}`
                                    : '不可派'}
                              </td>
                              <td className="min-w-[180px] break-words px-2 py-1 align-top text-muted-foreground">
                                {candidate.reason}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      ) : null}
    </article>
  );
};

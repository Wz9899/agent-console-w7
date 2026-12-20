import type {
  ActivityInfo,
  CredentialRequirement,
  IssueInfo,
  IssueStatus,
} from '@shared/api.interface';
import { ISSUE_STATUS_LABELS } from '@shared/api.interface';
import { isCredentialSatisfied } from '@shared/credential-guide';

export type PanoramaStatusKey =
  | 'pending'
  | 'blocked'
  | 'in_progress'
  | 'waiting_approval'
  | 'waiting_acceptance'
  | 'done'
  | 'rework';

export interface PanoramaStatusMeta {
  key: PanoramaStatusKey;
  label: string;
  nodeClass: string;
  dotClass: string;
  badgeClass: string;
}

export const PANORAMA_STATUS_META: Record<PanoramaStatusKey, PanoramaStatusMeta> = {
  pending: {
    key: 'pending',
    label: '待分派',
    nodeClass: 'border-border bg-secondary/70 text-muted-foreground',
    dotClass: 'bg-muted-foreground/50',
    badgeClass: 'border-border bg-muted text-muted-foreground',
  },
  blocked: {
    key: 'blocked',
    label: '被前置卡住',
    nodeClass: 'border-status-warning/60 bg-status-warning/10 text-status-warning',
    dotClass: 'bg-status-warning',
    badgeClass: 'border-status-warning/50 bg-status-warning/15 text-status-warning',
  },
  in_progress: {
    key: 'in_progress',
    label: '执行中',
    nodeClass: 'border-status-info/60 bg-status-info/10 text-status-info',
    dotClass: 'bg-status-info',
    badgeClass: 'border-status-info/50 bg-status-info/10 text-status-info',
  },
  waiting_approval: {
    key: 'waiting_approval',
    label: '待审批',
    nodeClass: 'border-primary/50 bg-primary/10 text-primary',
    dotClass: 'bg-primary',
    badgeClass: 'border-primary/40 bg-primary/10 text-primary',
  },
  waiting_acceptance: {
    key: 'waiting_acceptance',
    label: '待验收',
    nodeClass: 'border-status-success/50 bg-status-success/5 text-status-success',
    dotClass: 'bg-status-success/60',
    badgeClass: 'border-status-success/40 bg-status-success/5 text-status-success',
  },
  done: {
    key: 'done',
    label: '已收口',
    nodeClass: 'border-status-success/70 bg-status-success/15 text-status-success',
    dotClass: 'bg-status-success',
    badgeClass: 'border-status-success/50 bg-status-success/15 text-status-success',
  },
  rework: {
    key: 'rework',
    label: '返工中',
    nodeClass: 'border-status-danger/60 bg-status-danger/10 text-status-danger',
    dotClass: 'bg-status-danger',
    badgeClass: 'border-status-danger/50 bg-status-danger/10 text-status-danger',
  },
};

export const PANORAMA_STATUS_ORDER: PanoramaStatusKey[] = [
  'pending',
  'blocked',
  'in_progress',
  'waiting_approval',
  'waiting_acceptance',
  'done',
  'rework',
];

export function toPanoramaStatus(status: IssueStatus): PanoramaStatusKey {
  if (status === 'rejected' || status === 'rework' || status === 'cancelled') {
    return 'rework';
  }
  return status;
}

export function getStatusLabel(status: IssueStatus): string {
  if (status === 'rejected' || status === 'rework') return '返工中';
  return ISSUE_STATUS_LABELS[status];
}

export function getCredentialProgress(issue: IssueInfo): { submitted: number; total: number } {
  const total = issue.credentialsRequired.length;
  const submitted = issue.credentialsRequired.filter((req: CredentialRequirement) => {
    const value = issue.credentials.find((item) => item.key === req.key);
    if (!value) return false;
    return isCredentialSatisfied(req, value.value, value.link);
  }).length;
  return { submitted, total };
}

export function getDwellLabel(issue: IssueInfo): string {
  const startRaw = issue.startedAt ?? issue.createdAt;
  const endRaw =
    issue.status === 'done' || issue.status === 'cancelled'
      ? issue.completedAt ?? issue.updatedAt
      : null;
  if (!startRaw) return '待补';
  const start = new Date(startRaw).getTime();
  const end = endRaw ? new Date(endRaw).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '待补';
  const minutes = Math.floor((end - start) / 60000);
  if (minutes < 1) return '<1 分钟';
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours < 24) return restMinutes > 0 ? `${hours} 小时 ${restMinutes} 分` : `${hours} 小时`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours > 0 ? `${days} 天 ${restHours} 小时` : `${days} 天`;
}

export interface ReworkVoidInfo {
  targetIssueId: string | null;
  cascadedIds: string[];
  detail: string;
  createdAt: string;
}

export function getLatestReworkVoidInfo(activities: ActivityInfo[]): ReworkVoidInfo | null {
  const reworks = activities.filter(
    (activity: ActivityInfo) => activity.action === 'chain_rework',
  );
  if (reworks.length === 0) return null;
  const latest = reworks.reduce((best: ActivityInfo, item: ActivityInfo) =>
    new Date(item.createdAt).getTime() > new Date(best.createdAt).getTime() ? item : best,
  );
  const metaCascaded = latest.meta?.cascaded;
  const cascadedIds: string[] = Array.isArray(metaCascaded)
    ? metaCascaded.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    targetIssueId: latest.issueId,
    cascadedIds,
    detail: latest.detail,
    createdAt: latest.createdAt,
  };
}

export interface PanoramaNodeLayout {
  issue: IssueInfo;
  level: number;
  x: number;
  y: number;
}

export interface PanoramaEdgeLayout {
  fromId: string;
  toId: string;
  path: string;
}

export interface PanoramaLayout {
  nodes: PanoramaNodeLayout[];
  edges: PanoramaEdgeLayout[];
  width: number;
  height: number;
}

const CARD_WIDTH = 238;
const CARD_HEIGHT = 172;
const GAP_X = 52;
const GAP_Y = 22;

export function buildPanoramaLayout(issues: IssueInfo[]): PanoramaLayout {
  if (issues.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }
  const issueMap = new Map<string, IssueInfo>(issues.map((issue: IssueInfo) => [issue.id, issue]));
  const levelCache = new Map<string, number>();

  const computeLevel = (id: string, stack = new Set<string>()): number => {
    const cached = levelCache.get(id);
    if (cached !== undefined) return cached;
    if (stack.has(id)) return 0;
    stack.add(id);
    const issue = issueMap.get(id);
    const deps = issue?.dependsOn.filter((depId: string) => issueMap.has(depId)) ?? [];
    const level =
      deps.length === 0
        ? 0
        : Math.max(...deps.map((depId: string) => computeLevel(depId, stack) + 1));
    stack.delete(id);
    levelCache.set(id, level);
    return level;
  };

  const sorted = [...issues].sort((a: IssueInfo, b: IssueInfo) => a.seq - b.seq);
  const columns = new Map<number, IssueInfo[]>();
  for (const issue of sorted) {
    const level = computeLevel(issue.id);
    const column = columns.get(level) ?? [];
    column.push(issue);
    columns.set(level, column);
  }
  const maxLevel = Math.max(...Array.from(columns.keys()));
  const maxRows = Math.max(...Array.from(columns.values()).map((column) => column.length));
  const contentHeight = maxRows * CARD_HEIGHT + Math.max(0, maxRows - 1) * GAP_Y;
  const width = (maxLevel + 1) * CARD_WIDTH + maxLevel * GAP_X;
  const nodes: PanoramaNodeLayout[] = [];
  const positions = new Map<string, PanoramaNodeLayout>();

  for (const [level, column] of columns.entries()) {
    const columnHeight = column.length * CARD_HEIGHT + Math.max(0, column.length - 1) * GAP_Y;
    const offsetY = Math.max(0, (contentHeight - columnHeight) / 2);
    column.forEach((issue: IssueInfo, index: number) => {
      const layout: PanoramaNodeLayout = {
        issue,
        level,
        x: level * (CARD_WIDTH + GAP_X),
        y: offsetY + index * (CARD_HEIGHT + GAP_Y),
      };
      nodes.push(layout);
      positions.set(issue.id, layout);
    });
  }

  const edges: PanoramaEdgeLayout[] = [];
  for (const issue of sorted) {
    const to = positions.get(issue.id);
    if (!to) continue;
    for (const depId of issue.dependsOn) {
      const from = positions.get(depId);
      if (!from) continue;
      const x1 = from.x + CARD_WIDTH;
      const y1 = from.y + CARD_HEIGHT / 2;
      const x2 = to.x;
      const y2 = to.y + CARD_HEIGHT / 2;
      const delta = Math.max(24, (x2 - x1) / 2);
      edges.push({
        fromId: depId,
        toId: issue.id,
        path: `M ${x1} ${y1} C ${x1 + delta} ${y1}, ${x2 - delta} ${y2}, ${x2} ${y2}`,
      });
    }
  }

  return { nodes, edges, width, height: Math.max(contentHeight, CARD_HEIGHT) };
}

export const PANORAMA_CARD = {
  width: CARD_WIDTH,
  height: CARD_HEIGHT,
};

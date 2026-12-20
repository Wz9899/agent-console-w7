import type {
  ActivityInfo,
  ChainDetailResponse,
  ChainStatus,
  IssueInfo,
  IssueStatus,
} from '@shared/api.interface';

export type HandoverMomentKind = 'current' | 'rework' | 'rejected';

export interface HandoverMoment {
  key: string;
  kind: HandoverMomentKind;
  label: string;
  time: string | null;
}

export interface SnapshotIssue {
  issue: IssueInfo;
  status: IssueStatus;
  assigneeLabel: string;
  rejectionReason: string;
  voided: boolean;
}

export interface WaitSegment {
  key: string;
  issueId: string | null;
  text: string;
}

export interface ReturnItem {
  id: string;
  issueId: string | null;
  issueCode: string;
  issueTitle: string;
  missingItems: string[];
  returnedAt: string;
  returnedBy: string;
  reasonRaw: string;
  settledAt: string | null;
  status: 'settled' | 'open';
}

export interface VersionItem {
  version: string;
  linkText: string;
  reason: string;
  current: boolean;
}

export interface NextActionInfo {
  action: '改派' | '补凭证' | '提交验收' | '签收';
  actor: string;
  issueId: string | null;
  issueCode: string | null;
  basis: string;
  done: boolean;
}

export interface HandoverSnapshot {
  moment: HandoverMoment;
  timeLabel: string;
  chainStatus: ChainStatus;
  progressDone: number;
  progressTotal: number;
  issues: SnapshotIssue[];
  lastAction: ActivityInfo | null;
  waitSegments: WaitSegment[];
  currentReturns: ReturnItem[];
  latestHistoryReturn: ReturnItem | null;
  versions: VersionItem[];
  currentVersion: string | null;
  currentVersionStatus: string;
  nextAction: NextActionInfo;
}

function asMetaCascaded(activity: ActivityInfo): string[] {
  const raw = activity.meta?.cascaded;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '待补';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function orderActivitiesAsc(activities: ActivityInfo[]): ActivityInfo[] {
  return [...activities].sort(
    (a: ActivityInfo, b: ActivityInfo) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export function buildHandoverMoments(activities: ActivityInfo[]): HandoverMoment[] {
  const ordered = orderActivitiesAsc(activities);
  const moments: HandoverMoment[] = [
    { key: 'current', kind: 'current', label: '当前状态', time: null },
  ];
  const reworks = ordered.filter((activity: ActivityInfo) => activity.action === 'chain_rework');
  const rejections = ordered.filter((activity: ActivityInfo) => activity.action === 'issue_rejected');
  if (reworks.length > 0) {
    const latest = reworks[reworks.length - 1];
    moments.push({
      key: `rework:${latest.id}`,
      kind: 'rework',
      label: `返工刚发起 ${formatClock(latest.createdAt)}`,
      time: latest.createdAt,
    });
  }
  if (rejections.length > 0) {
    const latest = rejections[rejections.length - 1];
    moments.push({
      key: `rejected:${latest.id}`,
      kind: 'rejected',
      label: `退回后 ${formatClock(latest.createdAt)}`,
      time: latest.createdAt,
    });
  }
  return moments;
}

function parseMissingItems(detail: string, meta: unknown): string[] {
  const metaRecord =
    meta && typeof meta === 'object' && !Array.isArray(meta)
      ? (meta as Record<string, unknown>)
      : {};
  const metaMissing = Array.isArray(metaRecord.missing)
    ? metaRecord.missing.filter((item): item is string => typeof item === 'string')
    : [];
  if (metaMissing.length > 0) return metaMissing;
  const cleaned = detail.replace(/^凭证门禁退回：缺少(?:或不合格)?\s*/, '');
  if (!cleaned) return [];
  return cleaned
    .split('；')
    .map((part: string) =>
      part
        .replace(/（[^）]*）/g, '')
        .trim()
        .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2'),
    )
    .filter((part: string) => part.length > 0);
}

function parseAssignee(detail: string): string | null {
  const matched =
    detail.match(/(?:指派给|改派给)\s+(.+?)（/) ??
    detail.match(/自动交接给\s+(.+?)（/);
  return matched ? matched[1].trim() : null;
}

interface ReplayIssueState {
  status: IssueStatus;
  assigneeLabel: string;
  rejectionReason: string;
  voided: boolean;
}

function replaySnapshot(
  chain: ChainDetailResponse['chain'],
  activities: ActivityInfo[],
  cutoff: string,
): {
  chainStatus: ChainStatus;
  issueStates: Map<string, ReplayIssueState>;
  scopedActivities: ActivityInfo[];
} {
  const cutoffMs = new Date(cutoff).getTime();
  const scopedActivities = orderActivitiesAsc(activities).filter(
    (activity: ActivityInfo) => new Date(activity.createdAt).getTime() <= cutoffMs,
  );
  const issueByCode = new Map<string, IssueInfo>(
    chain.issues.map((issue: IssueInfo) => [issue.code, issue]),
  );
  const issueStates = new Map<string, ReplayIssueState>();
  for (const issue of chain.issues) {
    const hasDeps = issue.dependsOn.length > 0;
    issueStates.set(issue.id, {
      status: hasDeps ? 'blocked' : 'pending',
      assigneeLabel: issue.assigneeLabel || '未指派',
      rejectionReason: '',
      voided: false,
    });
  }
  let chainStatus: ChainStatus = 'active';

  for (const activity of scopedActivities) {
    if (activity.action === 'chain_rework') {
      chainStatus = 'active';
      if (activity.issueId) {
        const target = issueStates.get(activity.issueId);
        if (target) {
          target.status = 'rework';
          target.rejectionReason = activity.detail;
          target.voided = false;
        }
      }
      const cascaded = asMetaCascaded(activity);
      for (const issueId of cascaded) {
        const downstream = issueStates.get(issueId);
        if (!downstream) continue;
        downstream.status = 'cancelled';
        downstream.rejectionReason = `返工级联作废：${activity.detail}`;
        downstream.voided = true;
      }
      continue;
    }
    if (activity.action === 'chain_delivered') {
      chainStatus = 'delivered';
      continue;
    }
    if (activity.action === 'chain_accepted') {
      chainStatus = 'closed';
      continue;
    }
    if (!activity.issueId) continue;
    const state = issueStates.get(activity.issueId);
    if (!state) continue;
    if (activity.action === 'issue_assigned' || activity.action === 'issue_reassigned') {
      state.status = 'in_progress';
      state.rejectionReason = '';
      const assignee = parseAssignee(activity.detail);
      if (assignee) state.assigneeLabel = assignee;
      continue;
    }
    if (activity.action === 'issue_handoff') {
      state.status = 'in_progress';
      state.rejectionReason = '';
      const assignee = parseAssignee(activity.detail);
      if (assignee) state.assigneeLabel = assignee;
      continue;
    }
    if (activity.action === 'issue_rejected') {
      state.status = 'rejected';
      state.rejectionReason = activity.detail;
      continue;
    }
    if (activity.action === 'issue_submitted') {
      const issue = chain.issues.find((item: IssueInfo) => item.id === activity.issueId);
      state.status = issue?.requiresApproval ? 'waiting_approval' : 'waiting_acceptance';
      continue;
    }
    if (activity.action === 'issue_approval_passed') {
      state.status = 'waiting_acceptance';
      continue;
    }
    if (activity.action === 'issue_approval_rejected') {
      state.status = 'rejected';
      state.rejectionReason = activity.detail;
      continue;
    }
    if (activity.action === 'issue_done') {
      state.status = 'done';
      state.rejectionReason = '';
      state.voided = false;
      continue;
    }
    if (activity.action === 'issue_unblocked' || activity.action === 'issue_reset') {
      state.status = 'pending';
      state.rejectionReason = '';
      state.voided = false;
      continue;
    }
    if (activity.action === 'issue_cancelled') {
      state.status = 'cancelled';
      state.voided = true;
      state.rejectionReason = activity.detail;
    }
  }

  void issueByCode;
  return { chainStatus, issueStates, scopedActivities };
}

function shortTitle(title: string): string {
  const base = title.split(/[：:（(]/)[0].trim();
  if (base.length <= 12) return base;
  return `${base.slice(0, 12)}…`;
}

function buildWaitSegments(
  issues: SnapshotIssue[],
  chainStatus: ChainStatus,
  requesterName: string,
): WaitSegment[] {
  const sorted = [...issues].sort((a, b) => a.issue.seq - b.issue.seq);
  const codeById = new Map<string, string>(
    sorted.map((item: SnapshotIssue) => [item.issue.id, `L${item.issue.seq}`]),
  );
  const segments: WaitSegment[] = sorted.map((item: SnapshotIssue) => {
    const label = `L${item.issue.seq}`;
    const assignee = item.assigneeLabel || '承接方';
    const base = { key: item.issue.id, issueId: item.issue.id };
    if (item.status === 'done') {
      return { ...base, text: `${label} ${item.assigneeLabel || '承接方'}已收口` };
    }
    if (item.status === 'rejected') {
      return {
        ...base,
        text: `${assignee}等补 ${label} ${shortTitle(item.issue.title)}`,
      };
    }
    if (item.status === 'rework') {
      return {
        ...base,
        text: `${assignee}等重交 ${label} ${shortTitle(item.issue.title)}`,
      };
    }
    if (item.status === 'cancelled') {
      const depLabels =
        item.issue.dependsOn
          .map((depId: string) => codeById.get(depId))
          .filter((value): value is string => !!value)
          .join('、') || '前置';
      return { ...base, text: `${label} 已作废，等 ${depLabels} 重收口` };
    }
    if (item.status === 'blocked') {
      const depLabels =
        item.issue.dependsOn
          .map((depId: string) => codeById.get(depId))
          .filter((value): value is string => !!value)
          .join('、') || '前置';
      return { ...base, text: `${label} 等 ${depLabels} 收口` };
    }
    if (item.status === 'pending') {
      return { ...base, text: `${label} 等分派` };
    }
    if (item.status === 'waiting_approval') {
      return { ...base, text: `${label} 等审批` };
    }
    if (item.status === 'waiting_acceptance') {
      return { ...base, text: `${requesterName}等验收 ${label}` };
    }
    if (item.status === 'in_progress') {
      return {
        ...base,
        text: `${assignee}处理中 ${label} ${shortTitle(item.issue.title)}`,
      };
    }
    return { ...base, text: `${label} ${item.status}` };
  });

  if (chainStatus === 'delivered') {
    segments.push({
      key: 'chain-delivered',
      issueId: null,
      text: `${requesterName}等签收成品`,
    });
  } else if (chainStatus === 'closed') {
    segments.push({
      key: 'chain-closed',
      issueId: null,
      text: `${requesterName}已签收成品`,
    });
  }
  return segments;
}

function buildReturnItem(
  activity: ActivityInfo,
  issue: IssueInfo | undefined,
  scopedActivities: ActivityInfo[],
  cutoffMs: number | null,
): ReturnItem {
  const returnedMs = new Date(activity.createdAt).getTime();
  const settle = scopedActivities.find((candidate: ActivityInfo) => {
    if (candidate.issueId !== activity.issueId) return false;
    if (candidate.action !== 'issue_submitted' && candidate.action !== 'issue_done') return false;
    const candidateMs = new Date(candidate.createdAt).getTime();
    if (candidateMs <= returnedMs) return false;
    if (cutoffMs !== null && candidateMs > cutoffMs) return false;
    return true;
  });
  return {
    id: activity.id,
    issueId: activity.issueId,
    issueCode: issue?.code ?? '待补',
    issueTitle: issue?.title ?? '待补',
    missingItems: parseMissingItems(activity.detail, activity.meta),
    returnedAt: activity.createdAt,
    returnedBy: activity.actorName,
    reasonRaw: activity.detail,
    settledAt: settle?.createdAt ?? null,
    status: settle ? 'settled' : 'open',
  };
}

function parseVersions(
  detail: ChainDetailResponse,
  issues: SnapshotIssue[],
): {
  versions: VersionItem[];
  currentVersion: string | null;
  currentVersionStatus: string;
} {
  const versionMap = new Map<string, VersionItem>();
  for (const issue of detail.chain.issues) {
    for (const credential of issue.credentials) {
      const text = credential.value;
      const lineRegex = /(?:^|\n)\s*[-•·]?\s*(v\d+)\s*[：:]\s*([^\n]*)/g;
      let match: RegExpExecArray | null = lineRegex.exec(text);
      while (match) {
        const version = match[1];
        const rest = match[2];
        if (/作废原因/.test(rest)) {
          const parts = rest.split(/作废原因[：:]/);
          const linkText = parts[0].trim();
          const reason = parts.slice(1).join('作废原因：').trim();
          if (!versionMap.has(version)) {
            versionMap.set(version, {
              version,
              linkText,
              reason: reason || '待补',
              current: false,
            });
          }
        }
        match = lineRegex.exec(text);
      }
    }
  }

  let detectedCurrent: string | null = null;
  for (const issue of detail.chain.issues) {
    for (const credential of issue.credentials) {
      const matched = credential.value.match(/v(\d+)[^\n]{0,24}现行/);
      if (matched) detectedCurrent = `v${matched[1]}`;
    }
  }
  if (!detectedCurrent) {
    const reworkVersions: string[] = [];
    for (const activity of detail.activities) {
      if (activity.action !== 'chain_rework') continue;
      const matched = activity.detail.match(/v(\d+)\s*换片/);
      if (matched) reworkVersions.push(`v${matched[1]}`);
    }
    if (reworkVersions.length > 0) {
      reworkVersions.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
      detectedCurrent = reworkVersions[reworkVersions.length - 1];
    }
  }
  if (detectedCurrent) {
    const existing = versionMap.get(detectedCurrent);
    if (existing) {
      existing.current = true;
    } else {
      versionMap.set(detectedCurrent, {
        version: detectedCurrent,
        linkText: '',
        reason: '现行版本',
        current: true,
      });
    }
  }

  const versions = Array.from(versionMap.values()).sort(
    (a, b) => Number(a.version.slice(1)) - Number(b.version.slice(1)),
  );
  const currentVersion = detectedCurrent ?? versions[versions.length - 1]?.version ?? null;
  const currentIssue = issues.find((item: SnapshotIssue) =>
    detail.chain.issues.some(
      (issue: IssueInfo) =>
        issue.id === item.issue.id &&
        issue.credentials.some((credential) => /现行|v\d+/.test(credential.value)),
    ),
  );
  let currentVersionStatus = '待补';
  if (currentIssue) {
    if (
      currentIssue.status === 'rework' ||
      currentIssue.status === 'rejected' ||
      currentIssue.status === 'in_progress' ||
      currentIssue.status === 'pending' ||
      currentIssue.status === 'blocked' ||
      currentIssue.status === 'cancelled'
    ) {
      currentVersionStatus = '返工中，待重新提交';
    } else if (currentIssue.status === 'done') {
      currentVersionStatus = '现行版本';
    }
  } else if (currentVersion) {
    currentVersionStatus = '现行版本';
  }
  return { versions, currentVersion, currentVersionStatus };
}

function buildNextAction(
  chain: ChainDetailResponse['chain'],
  issues: SnapshotIssue[],
  chainStatus: ChainStatus,
): NextActionInfo {
  const requester = chain.requesterName || '提单人';
  if (chainStatus === 'closed') {
    return {
      action: '签收',
      actor: requester,
      issueId: null,
      issueCode: null,
      basis: '状态规则：链状态为已收口（closed），提单人已签收成品，无待办动作；保留签收候选用于确认闭环。',
      done: true,
    };
  }
  if (chainStatus === 'delivered') {
    return {
      action: '签收',
      actor: requester,
      issueId: null,
      issueCode: null,
      basis: '状态规则：链状态为待签收（delivered），由提单人签收后收口。',
      done: false,
    };
  }
  const sorted = [...issues].sort((a, b) => a.issue.seq - b.issue.seq);
  const pendingApproval = sorted.find(
    (item: SnapshotIssue) =>
      item.status === 'rejected' ||
      item.status === 'rework' ||
      item.status === 'in_progress' ||
      item.status === 'waiting_acceptance' ||
      item.status === 'waiting_approval' ||
      item.status === 'pending' ||
      item.status === 'blocked',
  );
  if (!pendingApproval) {
    return {
      action: '提交验收',
      actor: requester,
      issueId: null,
      issueCode: null,
      basis: '状态规则：当前没有待处理的退回、待分派或待验收环节。',
      done: false,
    };
  }
  const issue = pendingApproval.issue;
  const assignee = pendingApproval.assigneeLabel || '承接方';
  if (pendingApproval.status === 'rejected' || pendingApproval.status === 'rework') {
    return {
      action: '补凭证',
      actor: assignee,
      issueId: issue.id,
      issueCode: issue.code,
      basis: `状态规则：${pendingApproval.status === 'rejected' ? '退回' : '返工中'}环节须补齐被退回凭证后重新提交；${pendingApproval.rejectionReason || '缺少必需凭证'}`,
      done: false,
    };
  }
  if (pendingApproval.status === 'waiting_acceptance') {
    return {
      action: '提交验收',
      actor: assignee,
      issueId: issue.id,
      issueCode: issue.code,
      basis: '状态规则：待验收（waiting_acceptance）需承接方提交验收凭证。',
      done: false,
    };
  }
  if (pendingApproval.status === 'waiting_approval') {
    return {
      action: '提交验收',
      actor: '组长/管理员',
      issueId: issue.id,
      issueCode: issue.code,
      basis: '状态规则：待审批（waiting_approval）审批通过后进入验收。',
      done: false,
    };
  }
  if (pendingApproval.status === 'in_progress') {
    return {
      action: '补凭证',
      actor: assignee,
      issueId: issue.id,
      issueCode: issue.code,
      basis: '状态规则：执行中（in_progress）环节补齐凭证后可提交验收。',
      done: false,
    };
  }
  if (pendingApproval.status === 'pending') {
    return {
      action: '改派',
      actor: '组长/管理员',
      issueId: issue.id,
      issueCode: issue.code,
      basis: '状态规则：待分派（pending）需管理员或组长指派承接方。',
      done: false,
    };
  }
  return {
    action: '改派',
    actor: '组长/管理员',
    issueId: issue.id,
    issueCode: issue.code,
    basis: `状态规则：${pendingApproval.status === 'cancelled' ? '下游已级联作废，需等待前置重新收口或改派' : '被前置卡住（blocked），需等待前置收口或改派'}。`,
    done: false,
  };
}

export function buildHandoverSnapshot(
  detail: ChainDetailResponse,
  moment: HandoverMoment,
): HandoverSnapshot {
  const chain = detail.chain;
  const activities = orderActivitiesAsc(detail.activities);
  const cutoffMs = moment.time ? new Date(moment.time).getTime() : null;
  const scopedActivities =
    cutoffMs !== null
      ? activities.filter((activity: ActivityInfo) => new Date(activity.createdAt).getTime() <= cutoffMs)
      : activities;

  let chainStatus: ChainStatus = chain.status;
  let snapshotIssues: SnapshotIssue[];
  if (moment.kind === 'current') {
    snapshotIssues = chain.issues.map((issue: IssueInfo) => ({
      issue,
      status: issue.status,
      assigneeLabel: issue.assigneeLabel,
      rejectionReason: issue.rejectionReason,
      voided: false,
    }));
  } else {
    const replay = replaySnapshot(chain, activities, moment.time as string);
    chainStatus = replay.chainStatus;
    snapshotIssues = chain.issues.map((issue: IssueInfo) => {
      const state = replay.issueStates.get(issue.id);
      return {
        issue,
        status: state?.status ?? issue.status,
        assigneeLabel: state?.assigneeLabel ?? issue.assigneeLabel,
        rejectionReason: state?.rejectionReason ?? '',
        voided: state?.voided ?? false,
      };
    });
  }

  const issueById = new Map<string, IssueInfo>(chain.issues.map((issue: IssueInfo) => [issue.id, issue]));
  const reworkActs = scopedActivities.filter(
    (activity: ActivityInfo) => activity.action === 'chain_rework',
  );
  const roundStartMs =
    reworkActs.length > 0
      ? new Date(reworkActs[reworkActs.length - 1].createdAt).getTime()
      : new Date(chain.createdAt).getTime();

  const rejectionActs = scopedActivities.filter(
    (activity: ActivityInfo) => activity.action === 'issue_rejected',
  );
  const currentReturns = rejectionActs
    .filter((activity: ActivityInfo) => new Date(activity.createdAt).getTime() >= roundStartMs)
    .map((activity: ActivityInfo) =>
      buildReturnItem(
        activity,
        activity.issueId ? issueById.get(activity.issueId) : undefined,
        scopedActivities,
        cutoffMs,
      ),
    );
  const historyRejections = rejectionActs.filter(
    (activity: ActivityInfo) => new Date(activity.createdAt).getTime() < roundStartMs,
  );
  const latestHistoryReturn =
    historyRejections.length > 0
      ? buildReturnItem(
          historyRejections[historyRejections.length - 1],
          historyRejections[historyRejections.length - 1].issueId
            ? issueById.get(historyRejections[historyRejections.length - 1].issueId as string)
            : undefined,
          scopedActivities,
          cutoffMs,
        )
      : null;

  const versions = parseVersions(detail, snapshotIssues);
  return {
    moment,
    timeLabel: moment.time ? moment.time : '当前',
    chainStatus,
    progressDone: snapshotIssues.filter((item: SnapshotIssue) => item.status === 'done').length,
    progressTotal: snapshotIssues.length,
    issues: snapshotIssues,
    lastAction: scopedActivities.length > 0 ? scopedActivities[scopedActivities.length - 1] : null,
    waitSegments: buildWaitSegments(snapshotIssues, chainStatus, chain.requesterName),
    currentReturns,
    latestHistoryReturn,
    versions: versions.versions,
    currentVersion: versions.currentVersion,
    currentVersionStatus: versions.currentVersionStatus,
    nextAction: buildNextAction(chain, snapshotIssues, chainStatus),
  };
}

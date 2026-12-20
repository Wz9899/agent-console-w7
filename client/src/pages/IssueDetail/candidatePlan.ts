import type { AssignIssueRequest, CandidateItem } from '@shared/api.interface';

export interface AssignPlan {
  key: string;
  label: string;
  disabledReason: string;
  dto: AssignIssueRequest | null;
  successText: string;
}

/**
 * 按 server issue.service.ts assign 校验构造指派参数：
 * - direct: agent -> assigneeType 'agent' + agentId；human -> 'human' + memberId
 * - hybrid: 必须传 agentId（执行智能体）+ deciderMemberId（拍板人），且拍板人需具备 approve:<domain> 授权
 */
export function buildAssignPlan(candidate: CandidateItem, all: CandidateItem[]): AssignPlan {
  const key: string = `${candidate.kind}-${candidate.id}`;
  const decider: CandidateItem['hybridDecider'] = candidate.hybridDecider;

  if (candidate.recommendedAction === 'direct') {
    if (candidate.kind === 'agent') {
      const crossDomainLabel: string = candidate.crossDomain ? '跨域指派：' : '路由指派：';
      const dto: AssignIssueRequest = {
        assigneeType: 'agent',
        agentId: candidate.id,
        reason: `${crossDomainLabel}${candidate.name}（得分 ${candidate.score.total}）`,
      };
      return {
        key,
        label: '指派给该智能体',
        disabledReason: '',
        dto,
        successText: `${candidate.crossDomain ? '已跨域指派给智能体' : '已指派给智能体'} ${candidate.name}`,
      };
    }
    const dto: AssignIssueRequest = {
      assigneeType: 'human',
      memberId: candidate.id,
      reason: `路由指派：${candidate.name}（得分 ${candidate.score.total}）`,
    };
    return {
      key,
      label: '指派给该成员',
      disabledReason: '',
      dto,
      successText: `已指派给 ${candidate.name}`,
    };
  }

  if (candidate.recommendedAction === 'hybrid') {
    if (!decider) {
      return {
        key,
        label: '按人机协同指派',
        disabledReason: '缺少具备拍板授权的成员，无法组成人机协同',
        dto: null,
        successText: '',
      };
    }
    if (candidate.kind === 'agent') {
      const dto: AssignIssueRequest = {
        assigneeType: 'hybrid',
        agentId: candidate.id,
        deciderMemberId: decider.memberId,
        reason: `${candidate.crossDomain ? '跨域人机协同：' : '人机协同：'}${candidate.name} 执行、${decider.name} 拍板（得分 ${candidate.score.total}）`,
      };
      return {
        key,
        label: '按人机协同指派',
        disabledReason: '',
        dto,
        successText: `${candidate.crossDomain ? '已按跨域人机协同指派：' : '已按人机协同指派：'}${candidate.name} × ${decider.name} 拍板`,
      };
    }
    const executable: CandidateItem | undefined = all.find(
      (item: CandidateItem) => item.kind === 'agent' && item.recommendedAction !== 'none',
    );
    if (!executable) {
      return {
        key,
        label: '按人机协同指派',
        disabledReason: '域内暂无可承接的智能体，无法组成人机协同',
        dto: null,
        successText: '',
      };
    }
    const dto: AssignIssueRequest = {
      assigneeType: 'hybrid',
      agentId: executable.id,
      deciderMemberId: decider.memberId,
      reason: `人机协同：由 ${executable.name} 执行、${decider.name} 拍板（得分 ${executable.score.total}）`,
    };
    return {
      key,
      label: `协同指派（${executable.name} × ${decider.name}）`,
      disabledReason: '',
      dto,
      successText: `已按人机协同指派：${executable.name} × ${decider.name} 拍板`,
    };
  }

  const reasonText: string = candidate.blockers[0] ?? '当前候选不满足承接条件';
  return { key, label: '不可指派', disabledReason: reasonText, dto: null, successText: '' };
}

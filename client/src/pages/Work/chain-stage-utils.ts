import type { DomainInfo, ParseStage } from '@shared/api.interface';

export const NO_DEPENDENCY = 'none';
export const MAX_STAGES = 12;

export interface StageDependencyIssue {
  index: number;
  message: string;
}

export function createEmptyStage(
  domains: Map<string, DomainInfo>,
  dependsOnIndex: number | null,
  title: string,
): ParseStage {
  const defaultKey: string = domains.has('unclassified')
    ? 'unclassified'
    : Array.from(domains.keys())[0] ?? 'unclassified';
  const domain: DomainInfo | undefined = domains.get(defaultKey);
  return {
    title,
    description: '',
    domainKey: defaultKey,
    dependsOnIndex,
    requiresApproval: domain?.highRisk ?? false,
    credentialsRequired: domain?.credentials ?? [],
    matchedKeywords: [],
  };
}

export function removeStageAt(stages: ParseStage[], index: number): ParseStage[] {
  if (stages.length <= 1 || index < 0 || index >= stages.length) return stages;
  const removed: ParseStage = stages[index];
  const next: ParseStage[] = stages.filter(
    (_stage: ParseStage, stageIndex: number) => stageIndex !== index,
  );
  return next.map((stage: ParseStage) => {
    const dependency: number | null = stage.dependsOnIndex;
    if (dependency === null || dependency === undefined) return stage;
    let nextDependency: number | null = dependency;
    if (dependency === index) nextDependency = removed.dependsOnIndex;
    else if (dependency > index) nextDependency = dependency - 1;
    return { ...stage, dependsOnIndex: nextDependency };
  });
}

export function validateStageDependencies(stages: ParseStage[]): StageDependencyIssue[] {
  const issues: StageDependencyIssue[] = [];
  stages.forEach((stage: ParseStage, index: number) => {
    const dependency: number | null = stage.dependsOnIndex;
    if (dependency === null || dependency === undefined) return;
    if (!Number.isInteger(dependency) || dependency < 0 || dependency >= stages.length) {
      issues.push({ index, message: '前置环节不存在，请重新选择' });
      return;
    }
    if (dependency === index) {
      issues.push({ index, message: '前置环节不能选当前环节自己' });
      return;
    }
    if (dependency > index) {
      issues.push({ index, message: '前置环节不能选下游环节，否则会形成循环依赖' });
      return;
    }
    const visited = new Set<number>([index]);
    let cursor: number | null = dependency;
    while (cursor !== null && cursor !== undefined) {
      if (visited.has(cursor)) {
        issues.push({ index, message: '前置依赖形成环，请改选更早环节' });
        return;
      }
      visited.add(cursor);
      cursor = stages[cursor]?.dependsOnIndex ?? null;
    }
  });
  return issues;
}

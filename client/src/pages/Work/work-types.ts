import type { IssueInfo } from '@shared/api.interface';

export type WorkView = 'board' | 'list' | 'mine' | 'chain';

export const ALL_OPTION = 'all';

export function isIssueOverdue(issue: IssueInfo): boolean {
  if (!issue.slaDueAt) return false;
  if (issue.status === 'done' || issue.status === 'cancelled') return false;
  const due = new Date(issue.slaDueAt).getTime();
  if (Number.isNaN(due)) return false;
  return due < Date.now();
}

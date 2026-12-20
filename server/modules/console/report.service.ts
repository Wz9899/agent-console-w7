import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';
import {
  activityTable,
  agentTable,
  chainTable,
  domainConfigTable,
  issueTable,
  memberTable,
} from '@server/database/schema';
import {
  ISSUE_STATUS_LABELS,
  isMemberRole,
  isIssueStatus,
  type ReportOverview,
} from '@shared/api.interface';
import { ConsoleAuthService, type AuthContext, type ChainRow, type IssueRow } from './console-auth.service';
import { ACTIVE_ISSUE_STATUSES } from './console.constants';
import { mapIssueWithLookup, mapRequirements, type LookupMaps } from './console.mapper';
import { asStringArray, clamp, round1, round2 } from './console.util';

@Injectable()
export class ReportService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
  ) {}

  async getReports(ctx: AuthContext): Promise<ReportOverview> {
    const agents = await this.db.select().from(agentTable);
    const chains = await this.db.select().from(chainTable);
    const allIssues = await this.db.select().from(issueTable);
    const domains = await this.db.select().from(domainConfigTable).orderBy(domainConfigTable.sortOrder);
    const members = await this.db.select().from(memberTable);
    const reworkActs = await this.db
      .select({ chainId: activityTable.chainId })
      .from(activityTable)
      .where(eq(activityTable.action, 'chain_rework'));
    const reworkChains = new Set(reworkActs.map((a) => a.chainId).filter((id): id is string => !!id));

    const issuesByChain = new Map<string, IssueRow[]>();
    for (const issue of allIssues) {
      const list = issuesByChain.get(issue.chainId) ?? [];
      list.push(issue);
      issuesByChain.set(issue.chainId, list);
    }
    const visibleChains = chains.filter((chain) =>
      this.auth.canViewChain(chain, issuesByChain.get(chain.id) ?? [], ctx.member),
    );
    const visibleIds = new Set(visibleChains.map((c) => c.id));
    const issues = allIssues.filter((i) => visibleIds.has(i.chainId));
    const visibleChainRows: ChainRow[] = visibleChains;

    const maps: LookupMaps = {
      domainName: new Map(domains.map((d) => [d.key, d.name])),
      domainCredentials: new Map(domains.map((d) => [d.key, mapRequirements(d.credentials)])),
      memberName: new Map(members.map((m) => [m.id, m.name])),
      agentName: new Map(agents.map((a) => [a.id, a.name])),
    };

    const totalAgents = agents.length;
    const listedAgents = agents.filter((a) => a.status === 'listed' && !a.hardGate).length;
    const listedRate = {
      listed: listedAgents,
      total: totalAgents,
      rate: totalAgents > 0 ? round1((listedAgents / totalAgents) * 100) : 0,
    };

    const closedChains = visibleChainRows.filter((c) => c.status === 'closed');
    let onTime = 0;
    let closeHoursSum = 0;
    let closeHoursCount = 0;
    for (const chain of closedChains) {
      if (chain.slaDueAt && chain.closedAt) {
        if (new Date(chain.closedAt).getTime() <= new Date(chain.slaDueAt).getTime()) onTime += 1;
      }
      if (chain.closedAt) {
        closeHoursSum += (new Date(chain.closedAt).getTime() - new Date(chain.createdAt).getTime()) / 3600000;
        closeHoursCount += 1;
      }
    }
    const onTimeRate = {
      onTime,
      closed: closedChains.length,
      rate: closedChains.length > 0 ? round1((onTime / closedChains.length) * 100) : 0,
    };
    const avgCloseHours = closeHoursCount > 0 ? round1(closeHoursSum / closeHoursCount) : null;

    const byDomainMap = new Map<string, { total: number; open: number }>();
    for (const issue of issues) {
      const entry = byDomainMap.get(issue.domainKey) ?? { total: 0, open: 0 };
      entry.total += 1;
      if (issue.status !== 'done' && issue.status !== 'cancelled') entry.open += 1;
      byDomainMap.set(issue.domainKey, entry);
    }
    const byDomain = domains
      .filter((d) => byDomainMap.has(d.key))
      .map((d) => {
        const entry = byDomainMap.get(d.key) ?? { total: 0, open: 0 };
        return {
          domainKey: d.key,
          domainName: d.name,
          total: entry.total,
          open: entry.open,
        };
      });

    const activeStatusSet = new Set<string>(ACTIVE_ISSUE_STATUSES);
    const loadByMember = new Map<string, number>();
    for (const issue of issues) {
      if (issue.assigneeMemberId && activeStatusSet.has(issue.status)) {
        loadByMember.set(issue.assigneeMemberId, (loadByMember.get(issue.assigneeMemberId) ?? 0) + 1);
      }
    }
    const byMemberLoad = members
      .filter((m) => asStringArray(m.domains).length > 0 || (loadByMember.get(m.id) ?? 0) > 0)
      .map((m) => {
        const load = loadByMember.get(m.id) ?? 0;
        return {
          memberId: m.id,
          name: m.name,
          role: isMemberRole(m.role) ? m.role : 'requester',
          load,
          capacity: m.capacity,
          utilization: m.capacity > 0 ? round1(clamp((load / m.capacity) * 100)) : 0,
        };
      })
      .sort((a, b) => b.utilization - a.utilization);

    const now = Date.now();
    const overdueIssues = issues
      .filter(
        (i) =>
          i.status !== 'done' &&
          i.status !== 'cancelled' &&
          i.slaDueAt &&
          new Date(i.slaDueAt).getTime() < now,
      )
      .map((issue) => {
        const chain = visibleChainRows.find((c) => c.id === issue.chainId);
        const mapped = mapIssueWithLookup(
          issue,
          chain ?? { code: '', title: '' },
          maps,
        );
        return {
          id: issue.id,
          code: issue.code,
          title: issue.title,
          chainId: issue.chainId,
          chainCode: chain?.code ?? '',
          assigneeLabel: mapped.assigneeLabel,
          status: mapped.status,
          slaDueAt: issue.slaDueAt ? new Date(issue.slaDueAt).toISOString() : '',
          overdueHours: issue.slaDueAt
            ? round1((now - new Date(issue.slaDueAt).getTime()) / 3600000)
            : 0,
        };
      })
      .sort((a, b) => b.overdueHours - a.overdueHours);

    const chainCounts = {
      active: visibleChainRows.filter((c) => c.status === 'active').length,
      delivered: visibleChainRows.filter((c) => c.status === 'delivered').length,
      closed: visibleChainRows.filter((c) => c.status === 'closed').length,
    };

    const reworked = visibleChainRows.filter((c) => reworkChains.has(c.id)).length;
    const reworkRate = {
      reworked,
      total: visibleChainRows.length,
      rate: visibleChainRows.length > 0 ? round1((reworked / visibleChainRows.length) * 100) : 0,
    };

    const assigneeSplit = { agent: 0, human: 0, hybrid: 0, unassigned: 0 };
    for (const issue of issues) {
      if (issue.assigneeType === 'agent') assigneeSplit.agent += 1;
      else if (issue.assigneeType === 'human') assigneeSplit.human += 1;
      else if (issue.assigneeType === 'hybrid') assigneeSplit.hybrid += 1;
      else assigneeSplit.unassigned += 1;
    }

    void ISSUE_STATUS_LABELS;
    void isIssueStatus;
    void round2;

    return {
      listedRate,
      onTimeRate,
      avgCloseHours,
      byDomain,
      byMemberLoad,
      overdueIssues,
      chainCounts,
      reworkRate,
      assigneeSplit,
    };
  }
}

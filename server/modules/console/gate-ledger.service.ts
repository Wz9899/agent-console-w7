import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, eq } from 'drizzle-orm';
import {
  activityTable,
  agentTable,
  appSettingTable,
  chainTable,
  domainConfigTable,
  issueTable,
  memberTable,
} from '@server/database/schema';
import type {
  GateLedgerResponse,
  GateLedgerRow,
  GateLedgerSummary,
} from '@shared/api.interface';
import { ConsoleAuthService, type AuthContext, type ChainRow, type IssueRow } from './console-auth.service';
import { mapIssueWithLookup, mapRequirements, type LookupMaps } from './console.mapper';
import { asRecord, asStringArray, round1, toIso } from './console.util';

const HISTORY_SAMPLES_KEY = 'gate_ledger_history_samples';
const SETTLE_ACTIONS = new Set(['issue_submitted', 'issue_done']);

interface HistorySample {
  id: string;
  chainCode: string;
  issueCode: string;
  missingItems: string[];
  settledAt: string | null;
  handlerName: string;
  reasonRaw: string;
}

function parseMissingItems(detail: string, meta: unknown): string[] {
  const metaMissing = asStringArray(asRecord(meta).missing);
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

function parseHistorySamples(value: unknown): HistorySample[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item: unknown) => asRecord(item))
    .filter((rec) => typeof rec.id === 'string' && typeof rec.chainCode === 'string' && typeof rec.issueCode === 'string')
    .map((rec) => ({
      id: String(rec.id),
      chainCode: String(rec.chainCode),
      issueCode: String(rec.issueCode),
      missingItems: asStringArray(rec.missingItems),
      settledAt: toIso(typeof rec.settledAt === 'string' ? rec.settledAt : null),
      handlerName: typeof rec.handlerName === 'string' ? rec.handlerName : '待补',
      reasonRaw: typeof rec.reasonRaw === 'string' ? rec.reasonRaw : '',
    }));
}

function summarize(rows: GateLedgerRow[]): GateLedgerSummary {
  const settled = rows.filter((row) => row.status === 'settled').length;
  const complete = rows.filter(
    (row) =>
      row.returnedAt !== null &&
      row.settledAt !== null &&
      row.durationMinutes !== null,
  );
  const sum = complete.reduce((total, row) => total + (row.durationMinutes ?? 0), 0);
  return {
    total: rows.length,
    settled,
    open: rows.length - settled,
    avgMinutes: complete.length > 0 ? round1(sum / complete.length) : null,
    avgSampleCount: complete.length,
  };
}

@Injectable()
export class GateLedgerService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
  ) {}

  async getLedger(ctx: AuthContext): Promise<GateLedgerResponse> {
    const chains = await this.db.select().from(chainTable);
    const issues = await this.db.select().from(issueTable);
    const domains = await this.db.select().from(domainConfigTable);
    const members = await this.db.select().from(memberTable);
    const agents = await this.db.select().from(agentTable);
    const activities = await this.db
      .select()
      .from(activityTable)
      .orderBy(asc(activityTable.createdAt));
    const settingRows = await this.db
      .select()
      .from(appSettingTable)
      .where(eq(appSettingTable.key, HISTORY_SAMPLES_KEY))
      .limit(1);

    const issuesByChain = new Map<string, IssueRow[]>();
    for (const issue of issues) {
      const list = issuesByChain.get(issue.chainId) ?? [];
      list.push(issue);
      issuesByChain.set(issue.chainId, list);
    }
    const visibleChains = chains.filter((chain) =>
      this.auth.canViewChain(chain, issuesByChain.get(chain.id) ?? [], ctx.member),
    );
    const visibleChainIds = new Set(visibleChains.map((chain) => chain.id));
    const chainById = new Map<string, ChainRow>(visibleChains.map((chain) => [chain.id, chain]));
    const chainByCode = new Map<string, ChainRow>(visibleChains.map((chain) => [chain.code, chain]));
    const issueById = new Map<string, IssueRow>(issues.map((issue) => [issue.id, issue]));
    const issueByCode = new Map<string, IssueRow>(issues.map((issue) => [issue.code, issue]));

    const maps: LookupMaps = {
      domainName: new Map(domains.map((domain) => [domain.key, domain.name])),
      domainCredentials: new Map(domains.map((domain) => [domain.key, mapRequirements(domain.credentials)])),
      memberName: new Map(members.map((member) => [member.id, member.name])),
      agentName: new Map(agents.map((agent) => [agent.id, agent.name])),
    };

    const samples = parseHistorySamples(settingRows[0]?.value).filter((sample) =>
      chainByCode.has(sample.chainCode),
    );
    const sampleIssueKeys = new Set(
      samples.map((sample) => `${sample.chainCode}:${sample.issueCode}`),
    );

    const settleByIssue = new Map<string, Array<{ at: string; actorName: string }>>();
    for (const act of activities) {
      if (!act.issueId || !SETTLE_ACTIONS.has(act.action)) continue;
      const at = toIso(act.createdAt);
      if (!at) continue;
      const list = settleByIssue.get(act.issueId) ?? [];
      list.push({ at, actorName: act.actorName });
      settleByIssue.set(act.issueId, list);
    }

    const rows: GateLedgerRow[] = [];
    for (const act of activities) {
      if (act.action !== 'issue_rejected') continue;
      if (!act.chainId || !visibleChainIds.has(act.chainId) || !act.issueId) continue;
      const issue = issueById.get(act.issueId);
      const chain = chainById.get(act.chainId);
      if (!issue || !chain) continue;
      if (sampleIssueKeys.has(`${chain.code}:${issue.code}`)) continue;

      const detail = act.detail ?? '';
      const meta = asRecord(act.meta);
      const returnedAt = toIso(act.createdAt);
      const candidates = settleByIssue.get(issue.id) ?? [];
      const settle = returnedAt
        ? candidates.find((item) => new Date(item.at).getTime() > new Date(returnedAt).getTime())
        : undefined;
      const settledAt = settle?.at ?? null;
      let durationMinutes: number | null = null;
      if (returnedAt && settledAt) {
        const diff = new Date(settledAt).getTime() - new Date(returnedAt).getTime();
        durationMinutes = Math.max(0, Math.floor(diff / 60000));
      }
      const mapped = mapIssueWithLookup(issue, chain, maps);
      rows.push({
        id: act.id,
        source: 'activity',
        chainId: chain.id,
        chainCode: chain.code,
        issueId: issue.id,
        issueCode: issue.code,
        issueTitle: issue.title,
        domainKey: issue.domainKey,
        domainName: maps.domainName.get(issue.domainKey) ?? issue.domainKey,
        assigneeLabel: mapped.assigneeLabel,
        missingItems: parseMissingItems(detail, meta),
        returnedAt,
        settledAt,
        durationMinutes,
        handlerName: settle?.actorName ?? act.actorName,
        reasonRaw: detail,
        status: settle ? 'settled' : 'open',
      });
    }

    for (const sample of samples) {
      const chain = chainByCode.get(sample.chainCode);
      const issue = issueByCode.get(sample.issueCode);
      if (!chain) continue;
      const mapped = issue ? mapIssueWithLookup(issue, chain, maps) : null;
      const domainKey = issue?.domainKey ?? '';
      rows.push({
        id: `history:${sample.id}`,
        source: 'history_sample',
        chainId: chain.id,
        chainCode: chain.code,
        issueId: issue?.id ?? null,
        issueCode: sample.issueCode,
        issueTitle: issue?.title ?? '待补',
        domainKey,
        domainName: domainKey ? (maps.domainName.get(domainKey) ?? domainKey) : '待补',
        assigneeLabel: mapped?.assigneeLabel ?? '待补',
        missingItems: sample.missingItems,
        returnedAt: null,
        settledAt: sample.settledAt,
        durationMinutes: null,
        handlerName: sample.handlerName,
        reasonRaw: sample.reasonRaw,
        status: sample.settledAt ? 'settled' : 'open',
      });
    }

    rows.sort((a, b) => {
      const aTime = a.returnedAt ? new Date(a.returnedAt).getTime() : -1;
      const bTime = b.returnedAt ? new Date(b.returnedAt).getTime() : -1;
      if (aTime !== bTime) return bTime - aTime;
      const aSettled = a.settledAt ? new Date(a.settledAt).getTime() : 0;
      const bSettled = b.settledAt ? new Date(b.settledAt).getTime() : 0;
      return bSettled - aSettled;
    });

    return { rows, summary: summarize(rows) };
  }
}

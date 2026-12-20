import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { activityTable } from '@server/database/schema';
import type { ActivityInfo } from '@shared/api.interface';
import { ChainService } from './chain.service';
import { type AuthContext } from './console-auth.service';
import { mapActivity } from './console.mapper';

export interface AuditQuery {
  issueCode?: string;
  chainCode?: string;
  from?: string;
  to?: string;
  limit?: number;
}

@Injectable()
export class AuditService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly chains: ChainService,
  ) {}

  async listAudit(query: AuditQuery, ctx: AuthContext): Promise<ActivityInfo[]> {
    const visible = await this.chains.listChains(ctx, 400);
    const chainIds = visible.map((c) => c.id);
    if (chainIds.length === 0) return [];

    const chainCode = (query.chainCode ?? '').trim().toUpperCase();
    const issueCode = (query.issueCode ?? '').trim().toUpperCase();
    let scopedChainIds = chainIds;
    let issueIdFilter: string | null = null;

    if (chainCode) {
      scopedChainIds = visible.filter((c) => c.code.toUpperCase() === chainCode).map((c) => c.id);
    }
    if (issueCode) {
      for (const c of visible) {
        const hit = c.issues.find((i) => i.code.toUpperCase() === issueCode);
        if (hit) {
          issueIdFilter = hit.id;
          scopedChainIds = scopedChainIds.includes(hit.chainId) ? scopedChainIds : [...scopedChainIds, hit.chainId];
          break;
        }
      }
      if (!issueIdFilter) return [];
    }
    if (scopedChainIds.length === 0) return [];

    const conditions = [inArray(activityTable.chainId, scopedChainIds)];
    if (issueIdFilter) conditions.push(eq(activityTable.issueId, issueIdFilter));
    const fromDate = query.from ? new Date(query.from) : null;
    if (fromDate && !Number.isNaN(fromDate.getTime())) {
      conditions.push(gte(activityTable.createdAt, fromDate));
    }
    const toDate = query.to ? new Date(query.to) : null;
    if (toDate && !Number.isNaN(toDate.getTime())) {
      conditions.push(lte(activityTable.createdAt, toDate));
    }

    const limit = Math.max(1, Math.min(400, query.limit ?? 200));
    const rows = await this.db
      .select()
      .from(activityTable)
      .where(and(...conditions))
      .orderBy(desc(activityTable.createdAt))
      .limit(limit);
    return rows.map((r) => mapActivity(r));
  }
}

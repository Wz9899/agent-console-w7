import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { eq, isNotNull } from 'drizzle-orm';
import { chainTable, issueTable, memberTable } from '@server/database/schema';
import { isMemberRole, type ConsolePermissions, type MemberRole } from '@shared/api.interface';
import { asStringArray } from './console.util';

export type MemberRow = typeof memberTable.$inferSelect;
export type ChainRow = typeof chainTable.$inferSelect;
export type IssueRow = typeof issueTable.$inferSelect;

export interface AuthContext {
  member: MemberRow;
  permissions: ConsolePermissions;
}

@Injectable()
export class ConsoleAuthService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  buildPermissions(role: string): ConsolePermissions {
    const r: MemberRole = isMemberRole(role) ? role : 'requester';
    return {
      role: r,
      canManage: r === 'admin',
      canApprove: r === 'leader' || r === 'admin',
      canDispatch: r === 'admin' || r === 'leader',
      canManageAgents: r === 'admin',
      canSeeAll: r === 'admin',
    };
  }

  async resolve(req: Request): Promise<AuthContext> {
    const userContext = req.userContext;
    const userId = userContext?.userId;
    if (!userId) {
      throw new ForbiddenException('未获取到登录身份');
    }
    const bound = await this.db
      .select()
      .from(memberTable)
      .where(eq(memberTable.userId, userId))
      .limit(1);
    if (bound.length > 0) {
      return { member: bound[0], permissions: this.buildPermissions(bound[0].role) };
    }
    const realBound = await this.db
      .select()
      .from(memberTable)
      .where(isNotNull(memberTable.userId))
      .limit(1);
    let target: MemberRow | undefined;
    if (realBound.length === 0) {
      const admins = await this.db
        .select()
        .from(memberTable)
        .where(eq(memberTable.role, 'admin'))
        .limit(1);
      if (admins.length > 0) {
        const updated = await this.db
          .update(memberTable)
          .set({ userId, updatedAt: new Date() })
          .where(eq(memberTable.id, admins[0].id))
          .returning();
        target = updated[0];
      }
    }
    if (!target) {
      const name = userContext?.userName || '新成员';
      const created = await this.db
        .insert(memberTable)
        .values({
          userId,
          name,
          role: 'requester',
          title: '提单人',
          domains: [],
          capacity: 5,
          load: 0,
          cases: 0,
          success: 0,
          authorizedActions: [],
          isDemo: false,
        })
        .returning();
      target = created[0];
    }
    return { member: target, permissions: this.buildPermissions(target.role) };
  }

  isRequesterOf(chain: ChainRow, member: MemberRow): boolean {
    return (
      chain.requesterId === member.id ||
      (!!member.userId && chain.requesterUserId === member.userId)
    );
  }

  canViewChain(chain: ChainRow, issues: IssueRow[], member: MemberRow): boolean {
    if (member.role === 'admin') return true;
    if (this.isRequesterOf(chain, member)) return true;
    if (member.role === 'leader') {
      const domains = asStringArray(member.domains);
      return issues.some((i) => domains.includes(i.domainKey));
    }
    return issues.some(
      (i) => i.assigneeMemberId === member.id || i.deciderMemberId === member.id,
    );
  }
}

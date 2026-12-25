import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { asc, desc, eq } from 'drizzle-orm';
import { agentMemoryTable, agentTable, skillTable } from '@server/database/schema';
import { AgentRunnerService } from './agent-runner.service';

export interface AgentProfileResponse {
  agentId: string;
  constitution: string;
  workflow: string;
  version: number;
  memories: Array<{
    id: string;
    kind: string;
    title: string;
    content: string;
    createdAt: string;
  }>;
}

@Injectable()
export class AgentProfileService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly runner: AgentRunnerService,
  ) {}

  /** 同一道题跑两遍：不带记忆 vs 带记忆，用来看记忆有没有真的改变回答。 */
  async compareMemory(agentId: string, question: string): Promise<{
    plain: { answer: string; elapsedMs: number };
    withMemory: { answer: string; elapsedMs: number };
    memoryUsed: string;
  }> {
    const q = (question ?? '').trim();
    if (!q) throw new BadRequestException('问题不能为空');
    const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('智能体不存在');
    const match = /hub\.py\s+(\S+)/.exec(rows[0].entryCmd ?? '');
    if (!match) throw new BadRequestException('这个智能体没有可试跑的入口');
    const agentKey = match[1];
    const memories = await this.db
      .select()
      .from(agentMemoryTable)
      .where(eq(agentMemoryTable.agentId, agentId))
      .orderBy(desc(agentMemoryTable.createdAt))
      .limit(6);
    const memoryUsed = memories
      .filter((m) => m.kind === 'refactor')
      .slice(0, 3)
      .map((m) => m.title)
      .join('；');
    const plain = await this.runner.invoke(agentKey, q);
    const withMemory = await this.runner.invoke(agentKey, q, 300_000, memoryUsed);
    return {
      plain: { answer: plain.answer, elapsedMs: plain.elapsed_ms },
      withMemory: { answer: withMemory.answer, elapsedMs: withMemory.elapsed_ms },
      memoryUsed,
    };
  }

  async getProfile(agentId: string): Promise<AgentProfileResponse> {
    const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('智能体不存在');
    const agent = rows[0];
    const memories = await this.db
      .select()
      .from(agentMemoryTable)
      .where(eq(agentMemoryTable.agentId, agentId))
      .orderBy(desc(agentMemoryTable.createdAt));
    return {
      agentId,
      constitution: agent.constitution ?? '',
      workflow: agent.workflowText ?? '',
      version: agent.profileVersion ?? 1,
      memories: memories.map((m) => ({
        id: m.id,
        kind: m.kind,
        title: m.title,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /** 记一条记忆 / 改造：写进时间线，版本号 +1（只有改造才加版本）。 */
  async addMemory(
    agentId: string,
    input: { kind?: string; title?: string; content?: string },
  ): Promise<AgentProfileResponse> {
    const title = (input.title ?? '').trim();
    if (!title) throw new BadRequestException('标题不能为空');
    const kind = input.kind === 'refactor' ? 'refactor' : 'memory';
    const rows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (rows.length === 0) throw new NotFoundException('智能体不存在');
    await this.db.insert(agentMemoryTable).values({
      agentId,
      kind,
      title,
      content: (input.content ?? '').trim(),
    });
    if (kind === 'refactor') {
      await this.db
        .update(agentTable)
        .set({ profileVersion: (rows[0].profileVersion ?? 1) + 1 })
        .where(eq(agentTable.id, agentId));
    }
    return this.getProfile(agentId);
  }

  /** 给智能体挂一条已有 skill：skill 版本 +1，智能体版本 +1，时间线记一条改造。 */
  async attachSkill(agentId: string, skillId: string): Promise<AgentProfileResponse> {
    const agentRows = await this.db.select().from(agentTable).where(eq(agentTable.id, agentId)).limit(1);
    if (agentRows.length === 0) throw new NotFoundException('智能体不存在');
    const skillRows = await this.db.select().from(skillTable).where(eq(skillTable.id, skillId)).limit(1);
    if (skillRows.length === 0) throw new NotFoundException('技能不存在');
    const skill = skillRows[0];
    const ids = Array.isArray(skill.agentIds) ? (skill.agentIds as string[]) : [];
    if (!ids.includes(agentId)) {
      await this.db
        .update(skillTable)
        .set({ agentIds: [...ids, agentId], version: (skill.version ?? 1) + 1 })
        .where(eq(skillTable.id, skillId));
    }
    await this.db.insert(agentMemoryTable).values({
      agentId,
      kind: 'refactor',
      title: `挂载技能：${skill.name}`,
      content: `由工程师手动挂载 skill「${skill.name}」（v${(skill.version ?? 1) + 1}）`,
    });
    await this.db
      .update(agentTable)
      .set({ profileVersion: (agentRows[0].profileVersion ?? 1) + 1 })
      .where(eq(agentTable.id, agentId));
    return this.getProfile(agentId);
  }

  async listSkills() {
    const rows = await this.db.select().from(skillTable).orderBy(asc(skillTable.name));
    return rows.map((s) => ({ id: s.id, name: s.name, version: s.version }));
  }
}

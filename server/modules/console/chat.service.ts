import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, eq } from 'drizzle-orm';
import { chatMessageTable } from '@server/database/schema';
import {
  ISSUE_STATUS_LABELS,
  type ChatMessageInfo,
  type ChatSendResponse,
  type ParseStage,
} from '@shared/api.interface';
import { ChainService } from './chain.service';
import { ConsoleAuthService, type AuthContext } from './console-auth.service';
import { asRecord } from './console.util';

const CODE_REGEX = /CH-\d{4}(?:-L\d+)?/i;
const GREETING_REGEX = /^(你好|您好|hi|hello|嗨|在吗|帮助|help)[!！。.?\s]*$/i;

@Injectable()
export class ChatService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly auth: ConsoleAuthService,
    private readonly chains: ChainService,
  ) {}

  private mapRow(row: typeof chatMessageTable.$inferSelect): ChatMessageInfo {
    const meta = asRecord(row.meta);
    const suggestionRaw = asRecord(meta.suggestion);
    let suggestion: ChatMessageInfo['meta']['suggestion'];
    if (
      suggestionRaw &&
      typeof suggestionRaw.title === 'string' &&
      Array.isArray(suggestionRaw.stages)
    ) {
      suggestion = {
        title: suggestionRaw.title,
        stages: suggestionRaw.stages as ParseStage[],
      };
    }
    return {
      id: row.id,
      role: row.role === 'assistant' ? 'assistant' : 'user',
      content: row.content,
      chainId: row.chainId,
      meta: suggestion ? { suggestion } : {},
      createdAt: new Date(row.createdAt).toISOString(),
    };
  }

  async history(ctx: AuthContext): Promise<ChatMessageInfo[]> {
    const userId = ctx.member.userId ?? ctx.member.id;
    const rows = await this.db
      .select()
      .from(chatMessageTable)
      .where(eq(chatMessageTable.userId, userId))
      .orderBy(asc(chatMessageTable.createdAt))
      .limit(120);
    return rows.map((r) => this.mapRow(r));
  }

  private async insertMessage(
    userId: string,
    role: 'user' | 'assistant',
    content: string,
    chainId: string | null = null,
    meta: Record<string, unknown> = {},
  ): Promise<void> {
    await this.db.insert(chatMessageTable).values({
      userId,
      role,
      content,
      chainId,
      meta,
    });
  }

  private async statusReply(code: string, ctx: AuthContext): Promise<string> {
    const chains = await this.chains.listChains(ctx, 300);
    const upper = code.toUpperCase();
    const chain = chains.find((c) => c.code.toUpperCase() === upper);
    if (chain) {
      const lines = chain.issues.map((i) => {
        const creds = i.credentialsRequired
          .map((r) => `${r.name}${i.credentials.some((v) => v.key === r.key && (v.value || v.link)) ? '✓' : '✗'}`)
          .join(' ');
        return `- ${i.code} ${i.title}｜${ISSUE_STATUS_LABELS[i.status]}｜承接：${i.assigneeLabel}${creds ? `｜凭证：${creds}` : ''}`;
      });
      return `任务链 ${chain.code}（${chain.title}）当前进度 ${chain.progress.done}/${chain.progress.total}，状态：${chain.status}${chain.overdue ? '，已 SLA 逾期' : ''}\n${lines.join('\n')}`;
    }
    for (const c of chains) {
      const issue = c.issues.find((i) => i.code.toUpperCase() === upper);
      if (issue) {
        const creds = issue.credentialsRequired
          .map((r) => `${r.name}${issue.credentials.some((v) => v.key === r.key && (v.value || v.link)) ? '✓' : '✗'}`)
          .join(' ') || '无';
        return `环节 ${issue.code} ${issue.title}\n所属链：${c.code} ${c.title}\n状态：${ISSUE_STATUS_LABELS[issue.status]}｜域：${issue.domainName}｜承接：${issue.assigneeLabel}\n凭证门禁：${creds}${issue.rejectionReason ? `\n退回/驳回原因：${issue.rejectionReason}` : ''}`;
      }
    }
    return `未找到编号 ${code} 对应的任务链或环节（或无权查看）。`;
  }

  async send(contentRaw: string, ctx: AuthContext): Promise<ChatSendResponse> {
    const content = (contentRaw ?? '').trim();
    if (!content) throw new BadRequestException('请输入消息内容');
    if (content.length > 2000) throw new BadRequestException('消息不能超过 2000 字');
    const userId = ctx.member.userId ?? ctx.member.id;
    await this.insertMessage(userId, 'user', content);

    const codeMatch = CODE_REGEX.exec(content);
    if (codeMatch) {
      const reply = await this.statusReply(codeMatch[0], ctx);
      await this.insertMessage(userId, 'assistant', reply);
    } else if (GREETING_REGEX.test(content)) {
      const reply =
        '你好，我可以用一句话帮你建单（按域关键词规则拆链），也可以查询任务链或环节状态，例如输入「CH-0001」或「CH-0001-L2」。规则版拆解，未接模型。';
      await this.insertMessage(userId, 'assistant', reply);
    } else if (content.length < 4) {
      await this.insertMessage(
        userId,
        'assistant',
        '请再描述具体一点：可以是一句诉求（例如「新同事下周一入职，把账号、工位、门禁卡、笔记本都办齐」），或一个编号（例如 CH-0001）。',
      );
    } else {
      const parsed = await this.chains.parse(content);
      const title = content.length > 60 ? `${content.slice(0, 60)}…` : content;
      const lines = parsed.stages.map(
        (s, idx) =>
          `${idx + 1}. ${s.title}（${s.domainKey}，依赖：${s.dependsOnIndex === null ? '无' : `第 ${s.dependsOnIndex + 1} 环`}）`,
      );
      const reply = `规则版拆解，未接模型：按域关键词切出 ${parsed.stages.length} 个环节：\n${lines.join('\n')}\n可点击「确认建单」创建任务链，建单前可在新建页调整每一环。`;
      await this.insertMessage(userId, 'assistant', reply, null, {
        suggestion: { title, stages: parsed.stages },
      });
    }
    const rows = await this.db
      .select()
      .from(chatMessageTable)
      .where(and(eq(chatMessageTable.userId, userId)))
      .orderBy(asc(chatMessageTable.createdAt))
      .limit(120);
    return { messages: rows.map((r) => this.mapRow(r)) };
  }
}

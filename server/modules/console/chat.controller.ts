import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { ChatService } from './chat.service';
import { ConsoleAuthService } from './console-auth.service';

@Controller('api/chat')
@NeedLogin()
export class ChatController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly chat: ChatService,
  ) {}

  @Get()
  async history(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return { messages: await this.chat.history(ctx) };
  }

  @Post()
  async send(@Req() req: Request, @Body() body: { content?: string }) {
    const ctx = await this.auth.resolve(req);
    return this.chat.send(body?.content ?? '', ctx);
  }
}

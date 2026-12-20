import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { ConsoleAuthService } from './console-auth.service';
import { ConsoleQueryService } from './console-query.service';
import type { InboxBatchRequest } from '@shared/api.interface';

@Controller('api/inbox')
@NeedLogin()
export class InboxController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly query: ConsoleQueryService,
  ) {}

  @Get()
  async inbox(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.query.getInbox(ctx);
  }

  @Post('read')
  async markRead(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.query.markInboxRead(ctx);
  }

  @Post('batch')
  async batch(@Req() req: Request, @Body() body: InboxBatchRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.batchInbox(body, ctx);
  }
}

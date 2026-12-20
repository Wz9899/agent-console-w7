import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { AutomationUpsertRequest } from '@shared/api.interface';
import { ConsoleAuthService } from './console-auth.service';
import { ConsoleQueryService } from './console-query.service';

@Controller('api/automations')
@NeedLogin()
export class AutomationsController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly query: ConsoleQueryService,
  ) {}

  @Get()
  async list() {
    return this.query.listAutomations();
  }

  @Post()
  async create(@Req() req: Request, @Body() body: AutomationUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertAutomation(body, ctx);
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: AutomationUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertAutomation(body, ctx, id);
  }

  @Post(':id/toggle')
  async toggle(@Req() req: Request, @Param('id') id: string, @Body() body: { enabled?: boolean }) {
    const ctx = await this.auth.resolve(req);
    return this.query.toggleAutomation(id, !!body?.enabled, ctx);
  }
}

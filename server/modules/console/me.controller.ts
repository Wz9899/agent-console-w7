import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { NotifyPrefs, SavedViewInfo } from '@shared/api.interface';
import { ConsoleAuthService } from './console-auth.service';
import { ConsoleQueryService } from './console-query.service';
import { SettingsService } from './settings.service';

@Controller('api/me')
@NeedLogin()
export class MeController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly query: ConsoleQueryService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async me(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.query.getMe(ctx);
  }

  @Get('overview')
  async overview(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.query.getOverview(ctx);
  }

  @Get('notify')
  async getNotify(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.settings.getNotifyPrefs(ctx.member.id);
  }

  @Patch('notify')
  async updateNotify(@Req() req: Request, @Body() body: Partial<NotifyPrefs>) {
    const ctx = await this.auth.resolve(req);
    return this.settings.updateNotifyPrefs(ctx.member.id, body ?? {});
  }

  @Get('views')
  async views(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.settings.getSavedViews(ctx.member.id);
  }

  @Post('views')
  async addView(@Req() req: Request, @Body() body: Omit<SavedViewInfo, 'id'>) {
    const ctx = await this.auth.resolve(req);
    return this.query.addSavedView(body ?? { name: '', view: 'board', status: '', domainKey: '', assigneeType: '' }, ctx);
  }

  @Delete('views/:id')
  async removeView(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.query.removeSavedView(id, ctx);
  }

  @Post('inbox/read')
  async markInboxRead(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.query.markInboxRead(ctx);
  }
}

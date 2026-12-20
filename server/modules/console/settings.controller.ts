import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { NotifyPrefs } from '@shared/api.interface';
import { ConsoleAuthService } from './console-auth.service';
import { FEISHU_LINKS } from './console.constants';
import { SettingsService, type EnginePatch } from './settings.service';

@Controller('api/settings')
@NeedLogin()
export class SettingsController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async getSettings() {
    const engine = await this.settings.getEngine();
    return { engine, feishuLinks: FEISHU_LINKS };
  }

  @Put()
  async updateSettings(@Req() req: Request, @Body() body: EnginePatch) {
    const ctx = await this.auth.resolve(req);
    if (!ctx.permissions.canManage) {
      throw new ForbiddenException('仅管理员可修改引擎参数与接入配置');
    }
    const engine = await this.settings.updateEngine(body ?? {});
    return { engine, feishuLinks: FEISHU_LINKS };
  }

  @Get('notify')
  async getNotify(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.settings.getNotifyPrefs(ctx.member.id);
  }

  @Put('notify')
  async updateNotify(@Req() req: Request, @Body() body: Partial<NotifyPrefs>) {
    const ctx = await this.auth.resolve(req);
    return this.settings.updateNotifyPrefs(ctx.member.id, body ?? {});
  }
}

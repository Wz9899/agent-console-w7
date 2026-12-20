import { Controller, Get, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { AuditService } from './audit.service';
import { ConsoleAuthService } from './console-auth.service';

@Controller('api/audit')
@NeedLogin()
export class AuditController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(
    @Req() req: Request,
    @Query('issueCode') issueCode?: string,
    @Query('chainCode') chainCode?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const ctx = await this.auth.resolve(req);
    return this.audit.listAudit({ issueCode, chainCode, from, to }, ctx);
  }
}

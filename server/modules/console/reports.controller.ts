import { Controller, Get, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import { ConsoleAuthService } from './console-auth.service';
import { GateLedgerService } from './gate-ledger.service';
import { ReportService } from './report.service';

@Controller('api/reports')
@NeedLogin()
export class ReportsController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly reports: ReportService,
    private readonly gateLedger: GateLedgerService,
  ) {}

  @Get('gate-ledger')
  async ledger(@Req() req: Request) {
    return this.gateLedger.getLedger(await this.auth.resolve(req));
  }

  @Get()
  async overview(@Req() req: Request) {
    return this.reports.getReports(await this.auth.resolve(req));
  }
}

import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { OnboardingImportRequest, OnboardingReviewRequest } from '@shared/api.interface';
import { ConsoleAuthService } from './console-auth.service';
import { OnboardingService } from './onboarding.service';

@Controller('api/onboarding')
@NeedLogin()
export class OnboardingController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly onboarding: OnboardingService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.onboarding.list(ctx);
  }

  @Post('import')
  async importBatch(@Req() req: Request, @Body() body: OnboardingImportRequest) {
    const ctx = await this.auth.resolve(req);
    return this.onboarding.importBatch(body ?? { raw: '' }, ctx);
  }

  @Post(':id/review')
  async review(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: OnboardingReviewRequest,
  ) {
    const ctx = await this.auth.resolve(req);
    return this.onboarding.review(id, body ?? { action: 'reject' }, ctx);
  }
}

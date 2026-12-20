import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type { CreateChainRequest } from '@shared/api.interface';
import { ChainService } from './chain.service';
import { ConsoleAuthService } from './console-auth.service';

@Controller('api/chains')
@NeedLogin()
export class ChainsController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly chains: ChainService,
  ) {}

  @Post('parse')
  async parse(@Body() body: { text?: string }) {
    return this.chains.parse(body?.text ?? '');
  }

  @Get()
  async list(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    return this.chains.listChains(ctx, 300);
  }

  @Post()
  async create(@Req() req: Request, @Body() body: CreateChainRequest) {
    const ctx = await this.auth.resolve(req);
    return this.chains.createChain(body, ctx, body?.source);
  }

  @Get(':id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.chains.getChainDetail(id, ctx);
  }

  @Post(':id/accept')
  async accept(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.chains.acceptChain(id, ctx);
  }

  @Post(':id/rework')
  async rework(@Req() req: Request, @Param('id') id: string, @Body() body: { issueId?: string; reason?: string }) {
    const ctx = await this.auth.resolve(req);
    return this.chains.reworkChainIssue(id, body?.issueId ?? '', body?.reason ?? '', ctx);
  }
}

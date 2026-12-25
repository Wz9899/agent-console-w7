import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type {
  AssignIssueRequest,
  UpdateIssueCredentialRequirementsRequest,
  UpdateIssueRequest,
} from '@shared/api.interface';
import { ChainService } from './chain.service';
import { ConsoleAuthService } from './console-auth.service';
import {
  IssueService,
  type ApproveIssueInput,
  type BatchStatusInput,
  type SubmitCredentialsInput,
} from './issue.service';

@Controller('api/issues')
@NeedLogin()
export class IssuesController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly issues: IssueService,
    private readonly chains: ChainService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    const ctx = await this.auth.resolve(req);
    const list = await this.chains.listChains(ctx, 400);
    return { items: list.flatMap((c) => c.issues) };
  }

  @Post('batch/assign')
  async batchAssign(
    @Req() req: Request,
    @Body() body: AssignIssueRequest & { issueIds?: string[] },
  ) {
    const ctx = await this.auth.resolve(req);
    const { issueIds, ...dto } = body ?? { assigneeType: 'human' as const };
    return this.issues.batchAssign(issueIds ?? [], dto as AssignIssueRequest, ctx);
  }

  @Post('batch/status')
  async batchStatus(@Req() req: Request, @Body() body: BatchStatusInput) {
    const ctx = await this.auth.resolve(req);
    return this.issues.batchStatus(body, ctx);
  }

  @Get(':id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.issues.getIssueDetail(id, ctx);
  }

  @Get(':id/candidates')
  async candidates(
    @Req() req: Request,
    @Param('id') id: string,
    @Query('includeAllAgents') includeAllAgents?: string,
  ) {
    const ctx = await this.auth.resolve(req);
    const includeAll = includeAllAgents === 'true' || includeAllAgents === '1';
    return this.issues.getIssueCandidates(id, ctx, includeAll);
  }

  @Patch(':id')
  async updateIssue(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateIssueRequest,
  ) {
    const ctx = await this.auth.resolve(req);
    return this.issues.updateIssue(id, body ?? {}, ctx);
  }

  @Post(':id/assign')
  async assign(@Req() req: Request, @Param('id') id: string, @Body() body: AssignIssueRequest) {
    const ctx = await this.auth.resolve(req);
    return this.issues.assignIssue(id, body, ctx);
  }

  @Patch(':id/credential-requirements')
  async updateCredentialRequirements(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateIssueCredentialRequirementsRequest,
  ) {
    const ctx = await this.auth.resolve(req);
    return this.issues.updateCredentialRequirements(id, body ?? { requirements: [] }, ctx);
  }

  @Post(':id/submit')
  async submit(@Req() req: Request, @Param('id') id: string, @Body() body: SubmitCredentialsInput) {
    const ctx = await this.auth.resolve(req);
    return this.issues.submitIssue(id, body ?? { credentials: [] }, ctx);
  }

  @Post(':id/accept')
  async accept(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: { action?: 'accept' | 'reject'; comment?: string },
  ) {
    const ctx = await this.auth.resolve(req);
    return this.issues.acceptIssue(id, body?.action === 'reject' ? 'reject' : 'accept', body?.comment ?? '', ctx);
  }

  @Post(':id/run-agent')
  async runAgent(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.issues.runAgentOnIssue(id, ctx);
  }

  @Post(':id/approve')
  async approve(@Req() req: Request, @Param('id') id: string, @Body() body: ApproveIssueInput) {
    const ctx = await this.auth.resolve(req);
    return this.issues.approveIssue(id, body, ctx);
  }
}

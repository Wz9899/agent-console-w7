import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';
import type {
  AgentUpsertRequest,
  MemberUpdateRequest,
  SaveDomainRequest,
  SkillUpsertRequest,
} from '@shared/api.interface';
import { ConsoleAuthService } from './console-auth.service';
import { ConsoleQueryService } from './console-query.service';

@Controller('api')
@NeedLogin()
export class DirectoryController {
  constructor(
    private readonly auth: ConsoleAuthService,
    private readonly query: ConsoleQueryService,
  ) {}

  @Get('search')
  async search(@Req() req: Request, @Query('q') q: string) {
    const ctx = await this.auth.resolve(req);
    return this.query.search(q ?? '', ctx);
  }

  @Get('members')
  async members() {
    return this.query.listMembers();
  }

  @Patch('members/:id')
  async updateMember(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: MemberUpdateRequest,
  ) {
    const ctx = await this.auth.resolve(req);
    return this.query.updateMember(id, body, ctx);
  }

  @Get('members/:id')
  async memberDetail(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.query.getMemberDetail(id, ctx);
  }

  @Get('agents')
  async agents() {
    return this.query.listAgents();
  }

  @Post('agents')
  async createAgent(@Req() req: Request, @Body() body: AgentUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertAgent(body, ctx);
  }

  @Get('agents/:id')
  async agentDetail(@Req() req: Request, @Param('id') id: string) {
    const ctx = await this.auth.resolve(req);
    return this.query.getAgentDetail(id, ctx);
  }

  @Patch('agents/:id')
  async updateAgent(@Req() req: Request, @Param('id') id: string, @Body() body: AgentUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertAgent(body, ctx, id);
  }

  @Post('agents/:id/status')
  async agentStatus(@Req() req: Request, @Param('id') id: string, @Body() body: { status?: string }) {
    const ctx = await this.auth.resolve(req);
    return this.query.updateAgentStatus(id, body?.status ?? '', ctx);
  }

  @Get('skills')
  async skills() {
    return this.query.listSkills();
  }

  @Post('skills')
  async createSkill(@Req() req: Request, @Body() body: SkillUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertSkill(body, ctx);
  }

  @Patch('skills/:id')
  async updateSkill(@Req() req: Request, @Param('id') id: string, @Body() body: SkillUpsertRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.upsertSkill(body, ctx, id);
  }

  @Get('domains')
  async domains() {
    return this.query.listDomains();
  }

  @Post('domains')
  async saveDomain(@Req() req: Request, @Body() body: SaveDomainRequest) {
    const ctx = await this.auth.resolve(req);
    return this.query.saveDomain(body, ctx);
  }
}

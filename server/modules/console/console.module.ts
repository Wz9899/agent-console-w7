import { Module } from '@nestjs/common';
import { AgentProfileService } from './agent-profile.service';
import { AgentRunnerService } from './agent-runner.service';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { AutomationsController } from './automations.controller';
import { ChainService } from './chain.service';
import { ChainsController } from './chains.controller';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { ConsoleAuthService } from './console-auth.service';
import { ConsoleQueryService } from './console-query.service';
import { DirectoryController } from './directory.controller';
import { GateLedgerService } from './gate-ledger.service';
import { InboxController } from './inbox.controller';
import { IssueService } from './issue.service';
import { IssuesController } from './issues.controller';
import { MeController } from './me.controller';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { ReportService } from './report.service';
import { ReportsController } from './reports.controller';
import { RouteService } from './route.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  controllers: [
    MeController,
    InboxController,
    ChainsController,
    IssuesController,
    DirectoryController,
    SettingsController,
    ChatController,
    AutomationsController,
    ReportsController,
    AuditController,
    OnboardingController,
  ],
  providers: [
    AgentRunnerService,
    AgentProfileService,
    ConsoleAuthService,
    SettingsService,
    RouteService,
    ChainService,
    IssueService,
    ReportService,
    GateLedgerService,
    ConsoleQueryService,
    ChatService,
    AuditService,
    OnboardingService,
  ],
  exports: [ConsoleAuthService],
})
export class ConsoleModule {}

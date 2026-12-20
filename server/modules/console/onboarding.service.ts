import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';
import { agentTable, domainConfigTable } from '@server/database/schema';
import {
  computeAdmissionBreakdown,
  type AgentOnboardingInfo,
  type OnboardingCandidateInfo,
  type OnboardingCheck,
  type OnboardingImportRequest,
  type OnboardingMissingCategory,
  type OnboardingReviewRequest,
  type OnboardingReviewStatus,
  type OnboardingVerdict,
} from '@shared/api.interface';
import type { AuthContext } from './console-auth.service';
import { SettingsService } from './settings.service';

const STORAGE_KEY = 'onboarding_records';
const INTERNAL_REPO_REGEX =
  /(intranet|internal|corp|localhost|\.local\b|gitlab\.thundersoft|git\.[a-z0-9.-]+\.(com|cn)|^http:\/\/10\.|^http:\/\/192\.168\.|^http:\/\/172\.(1[6-9]|2\d|3[01])\.)/i;
const ANY_URL_REGEX = /^https?:\/\/[^\s]+$/i;

interface RawOnboardingItem {
  name?: unknown;
  domain?: unknown;
  repo?: unknown;
  entry?: unknown;
  assertions?: unknown;
  runs?: unknown;
  nodes?: unknown;
  maintainer?: unknown;
  verdict?: unknown;
  missing?: unknown;
  author?: unknown;
  source?: unknown;
  source_url?: unknown;
}

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settings: SettingsService,
  ) {}

  private toInt(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = typeof value === 'number' ? value : Number(String(value).trim());
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  }

  private toStringValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  private hostOf(repo: string): string {
    try {
      return new URL(repo).host;
    } catch {
      return '';
    }
  }

  private computeScore(
    assertions: number | null,
    runs: number | null,
    nodes: number | null,
  ): number | null {
    return computeAdmissionBreakdown(assertions, runs, nodes).total;
  }

  private givenMissing(provided: unknown): string[] {
    return Array.isArray(provided)
      ? provided.map((v) => this.toStringValue(v)).filter(Boolean)
      : [];
  }

  private findMissing(missing: string[], pattern: RegExp): string {
    return missing.find((item) => pattern.test(item)) ?? '';
  }

  private buildChecks(item: RawOnboardingItem): OnboardingCheck[] {
    const repo = this.toStringValue(item.repo);
    const entry = this.toStringValue(item.entry);
    const assertions = this.toInt(item.assertions);
    const runs = this.toInt(item.runs);
    const nodes = this.toInt(item.nodes);
    const missing = this.givenMissing(item.missing);
    const missingText = missing.join(' ');

    let repoCheck: OnboardingCheck;
    if (!repo) {
      repoCheck = { key: 'repo', label: '代码可公开打开', passed: false, reason: '缺少仓库地址' };
    } else if (!ANY_URL_REGEX.test(repo)) {
      repoCheck = {
        key: 'repo',
        label: '代码可公开打开',
        passed: false,
        reason: /内网|gitlab|私有|授权/i.test(repo)
          ? '内网仓库或需要作者授权访问'
          : '仓库地址不是有效链接',
      };
    } else if (INTERNAL_REPO_REGEX.test(repo) || /njoa\.nj\.thundersoft\.com/i.test(repo)) {
      repoCheck = {
        key: 'repo',
        label: '代码可公开打开',
        passed: false,
        reason: '内网仓库或需要作者授权访问',
      };
    } else if (/公网不可达|API\s*404|(^|[^0-9])404([^0-9]|$)|私有或未公开/i.test(missingText)) {
      repoCheck = {
        key: 'repo',
        label: '代码可公开打开',
        passed: false,
        reason: '仓库公网不可达（404 / 私有或未公开）',
      };
    } else {
      repoCheck = { key: 'repo', label: '代码可公开打开', passed: true, reason: `公开可访问（${this.hostOf(repo) || '链接'}）` };
    }

    const entryBlock = this.findMissing(
      missing,
      /无可核验的可运行入口|非.{0,12}可运行入口|无可对应.{0,12}入口/i,
    );
    const entryNonRunnable = /非.{0,12}可运行入口|无可运行入口/.test(entry);
    let entryCheck: OnboardingCheck;
    if (!entry) {
      entryCheck = { key: 'entry', label: '有可运行入口', passed: false, reason: '缺少可运行入口命令' };
    } else if (entryBlock || entryNonRunnable) {
      entryCheck = {
        key: 'entry',
        label: '有可运行入口',
        passed: false,
        reason: entryBlock || `未核验到可运行入口：${entry}`,
      };
    } else {
      entryCheck = { key: 'entry', label: '有可运行入口', passed: true, reason: `入口：${entry}` };
    }

    const implBlock = this.findMissing(
      missing,
      /未推送|未提供.{0,10}实现|真实实现.{0,14}(?:未核验|未能核验)|实现.{0,14}(?:未核验|未能核验)|无真实现/i,
    );
    const hasImplementation = (assertions ?? 0) > 0 || (runs ?? 0) > 0 || (nodes ?? 0) > 0;
    let implCheck: OnboardingCheck;
    if (implBlock) {
      implCheck = { key: 'implementation', label: '包含真实现', passed: false, reason: implBlock };
    } else if (hasImplementation) {
      implCheck = {
        key: 'implementation',
        label: '包含真实现',
        passed: true,
        reason: `断言 ${assertions ?? 0} · 跑批 ${runs ?? 0} · 节点 ${nodes ?? 0}`,
      };
    } else if (repoCheck.passed && entryCheck.passed) {
      implCheck = {
        key: 'implementation',
        label: '包含真实现',
        passed: true,
        reason: '公开仓库与入口可核对（断言 / 跑批 / 节点未在本环境实跑）',
      };
    } else {
      implCheck = {
        key: 'implementation',
        label: '包含真实现',
        passed: false,
        reason: '未提供断言 / 跑批 / 节点证据',
      };
    }

    return [repoCheck, implCheck, entryCheck];
  }

  private deriveVerdict(checks: OnboardingCheck[], missing: string[], repo: string): OnboardingVerdict {
    if (checks.every((c) => c.passed)) return '可直接接入';
    const repoCheck = checks.find((c) => c.key === 'repo');
    const missingText = missing.join(' ');
    const permissionBlocked =
      (repoCheck !== undefined &&
        !repoCheck.passed &&
        /内网|授权|不可达|未公开|404/.test(repoCheck.reason)) ||
      /需飞书登录|BBS.{0,12}飞书登录|公网不可读|公网不可达|API\s*404|(^|[^0-9])404([^0-9]|$)|内网\s*GitLab|未附仓库地址|需作者开放权限/i.test(
        missingText,
      ) ||
      /内网\s*GitLab|njoa\.nj\.thundersoft\.com/i.test(repo);
    return permissionBlocked ? '待补权限' : '只能登记';
  }

  private classifyMissing(repo: string, missing: string[]): OnboardingMissingCategory | null {
    const missingText = missing.join(' ');
    if (repo && ANY_URL_REGEX.test(repo) && /公网不可达|API\s*404|(^|[^0-9])404([^0-9]|$)/i.test(missingText)) {
      return 'A';
    }
    if (/内网\s*GitLab|njoa\.nj\.thundersoft\.com/i.test(repo) || /内网\s*GitLab/i.test(missingText)) {
      return 'B';
    }
    if (/BBS.{0,16}飞书登录|需飞书登录|公网不可读/i.test(missingText) || !repo) return 'C';
    return null;
  }

  private deriveMissing(checks: OnboardingCheck[], missing: string[]): string[] {
    const failed = checks.filter((c) => !c.passed).map((c) => `${c.label}：${c.reason}`);
    return Array.from(new Set([...missing, ...failed]));
  }

  private parseRawItems(raw: string): RawOnboardingItem[] {
    const text = raw.trim();
    if (!text) return [];
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) return parsed.map((p) => (p && typeof p === 'object' ? (p as RawOnboardingItem) : {}));
        if (parsed && typeof parsed === 'object') {
          const arr = (parsed as { items?: unknown }).items;
          if (Array.isArray(arr)) return arr.map((p) => (p && typeof p === 'object' ? (p as RawOnboardingItem) : {}));
          return [parsed as RawOnboardingItem];
        }
        return [];
      } catch {
        throw new BadRequestException('JSON 格式不合法，请检查后重试');
      }
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.map((line) => {
      if (/^https?:\/\//i.test(line)) return { repo: line };
      const parts = line.split(/[,，\t|]/).map((p) => p.trim());
      return {
        name: parts[0] ?? '',
        domain: parts[1] ?? '',
        repo: parts[2] ?? '',
        entry: parts[3] ?? '',
        assertions: parts[4] ?? '',
        runs: parts[5] ?? '',
        nodes: parts[6] ?? '',
        maintainer: parts[7] ?? '',
      };
    });
  }

  private async loadRecords(): Promise<OnboardingCandidateInfo[]> {
    const raw = await this.settings.getRaw(STORAGE_KEY);
    if (!raw || typeof raw !== 'object') return [];
    const list = (raw as { records?: unknown }).records;
    if (!Array.isArray(list)) return [];
    return (list as OnboardingCandidateInfo[]).map((record) => {
      const repo = typeof record.repo === 'string' ? record.repo : '';
      const missing = Array.isArray(record.missing) ? record.missing : [];
      const missingCategory =
        record.missingCategory ??
        (record.verdict === '待补权限' ? this.classifyMissing(repo, missing) : null);
      return {
        ...record,
        sourceUrl: typeof record.sourceUrl === 'string' ? record.sourceUrl : '',
        missingCategory,
      };
    });
  }

  private async saveRecords(records: OnboardingCandidateInfo[]): Promise<void> {
    await this.settings.setRaw(STORAGE_KEY, { records });
  }

  async list(ctx: AuthContext): Promise<{ records: OnboardingCandidateInfo[]; threshold: number }> {
    void ctx;
    const engine = await this.settings.getEngine();
    const records = await this.loadRecords();
    return { records, threshold: engine.admissionThreshold };
  }

  private buildRecord(
    item: RawOnboardingItem,
    req: OnboardingImportRequest,
    idx: number,
  ): OnboardingCandidateInfo {
    const repo = this.toStringValue(item.repo);
    const fallbackName = this.hostOf(repo).split('.')[0] || `候选-${idx + 1}`;
    const name = this.toStringValue(item.name) || fallbackName;
    const domain = this.toStringValue(item.domain) || 'unclassified';
    const entry = this.toStringValue(item.entry);
    const assertions = this.toInt(item.assertions);
    const runs = this.toInt(item.runs);
    const nodes = this.toInt(item.nodes);
    const maintainer = this.toStringValue(item.maintainer);
    const sourceUrl = this.toStringValue(item.source_url);
    const checks = this.buildChecks(item);
    const baseMissing = this.givenMissing(item.missing);
    const verdict = this.deriveVerdict(checks, baseMissing, repo);
    const missing = this.deriveMissing(checks, baseMissing);
    const missingCategory = verdict === '待补权限' ? this.classifyMissing(repo, missing) : null;
    const admissionScore = verdict === '待补权限' ? null : this.computeScore(assertions, runs, nodes);
    return {
      id: `ob-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      domain,
      repo,
      entry,
      assertions,
      runs,
      nodes,
      maintainer,
      author: this.toStringValue(item.author) || maintainer || (req.author ?? '').trim() || '外部提交',
      source: this.toStringValue(item.source) || (req.source ?? '').trim() || this.hostOf(repo) || '粘贴导入',
      sourceUrl,
      verdict,
      missingCategory,
      missing,
      checks,
      admissionScore,
      reviewStatus: 'pending' as OnboardingReviewStatus,
      reviewedBy: '',
      reviewedAt: null,
      agentId: null,
      note: '',
      createdAt: new Date().toISOString(),
    };
  }

  async importBatch(req: OnboardingImportRequest, ctx: AuthContext): Promise<{ records: OnboardingCandidateInfo[]; threshold: number }> {
    if (!ctx.permissions.canManageAgents) throw new ForbiddenException('仅管理员可批量接入');
    const raw = typeof req?.raw === 'string' ? req.raw : '';
    const items = this.parseRawItems(raw);
    if (items.length === 0) throw new BadRequestException('请粘贴至少一条链接或 JSON 记录');
    if (items.length > 100) throw new BadRequestException('单次最多导入 100 条');
    const created = items.map((item, idx) => this.buildRecord(item, req ?? { raw: '' }, idx));
    const existing = req?.replace === true ? [] : await this.loadRecords();
    const next = [...created, ...existing].slice(0, 500);
    await this.saveRecords(next);
    const engine = await this.settings.getEngine();
    return { records: next, threshold: engine.admissionThreshold };
  }

  async review(
    id: string,
    body: OnboardingReviewRequest,
    ctx: AuthContext,
  ): Promise<{ record: OnboardingCandidateInfo; threshold: number }> {
    if (!ctx.permissions.canManageAgents) throw new ForbiddenException('仅管理员可复核接入申请');
    const action = body?.action;
    if (action !== 'approve' && action !== 'reject') throw new BadRequestException('复核动作非法');
    const records = await this.loadRecords();
    const idx = records.findIndex((r) => r.id === id);
    if (idx < 0) throw new NotFoundException('接入记录不存在');
    const record = records[idx];
    if (record.reviewStatus !== 'pending') throw new BadRequestException('该记录已复核');

    const next: OnboardingCandidateInfo = {
      ...record,
      reviewStatus: action === 'approve' ? 'approved' : 'rejected',
      reviewedBy: ctx.member.name,
      reviewedAt: new Date().toISOString(),
      note: (body?.note ?? '').trim().slice(0, 500),
    };

    const registerOnly = record.verdict === '只能登记';
    if (action === 'approve' && (record.verdict === '可直接接入' || registerOnly)) {
      const engine = await this.settings.getEngine();
      const domainRows = await this.db.select().from(domainConfigTable);
      const validKeys = new Set(domainRows.map((d) => d.key));
      const domainKey = validKeys.has(record.domain)
        ? record.domain
        : validKeys.has('unclassified')
          ? 'unclassified'
          : domainRows[0]?.key ?? '';
      if (!domainKey) throw new BadRequestException('尚未配置任何域，无法上架');
      const passedAll = record.checks.every((c) => c.passed);
      const status = !registerOnly && passedAll ? 'listed' : 'unlisted';
      const failures = record.checks
        .filter((c) => !c.passed)
        .map((c) => `${c.label}：${c.reason}`);
      const inserted = await this.db
        .insert(agentTable)
        .values({
          name: record.name.slice(0, 200),
          domains: [domainKey],
          tags: [
            '批量接入',
            ...(!registerOnly && passedAll ? ['三验通过'] : []),
            ...(registerOnly ? ['未验证'] : []),
            record.source,
          ].filter(Boolean),
          repoUrl: record.repo.slice(0, 500),
          entryCmd: record.entry.slice(0, 200),
          assertions: record.assertions,
          runs: record.runs,
          nodes: record.nodes,
          maintainer: record.maintainer.slice(0, 100),
          admissionScore: record.admissionScore,
          hardGate: registerOnly ? failures.join('；') || '未验证' : null,
          status,
          summary: `来源：${record.source}；作者：${record.author}${record.sourceUrl ? `；来源链接：${record.sourceUrl}` : ''}`.slice(0, 1000),
        })
        .returning();
      next.agentId = inserted[0]?.id ?? null;
      if (registerOnly) {
        next.note = next.note || '已登记到智能体档案（未验证），不进入派活池';
      } else if (passedAll) {
        next.note = next.note || `三验全过，管理员复核通过上架（准入分 ${record.admissionScore ?? '—'} / 阈值 ${engine.admissionThreshold}）`;
      } else {
        next.note = next.note || `三验未全部通过，已登记但不可派活`;
      }
    }

    const updated = [...records];
    updated[idx] = next;
    await this.saveRecords(updated);
    const engine = await this.settings.getEngine();
    return { record: next, threshold: engine.admissionThreshold };
  }

  async findAgentMeta(agentId: string): Promise<AgentOnboardingInfo | null> {
    const records = await this.loadRecords();
    const record = records.find((item) => item.agentId === agentId);
    if (!record) return null;
    return {
      author: record.author,
      source: record.source,
      sourceUrl: record.sourceUrl ?? '',
      verdict: record.verdict,
      checks: record.checks,
      missing: record.missing,
      missingCategory: record.missingCategory ?? null,
    };
  }
}

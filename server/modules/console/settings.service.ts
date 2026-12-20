import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq, sql } from 'drizzle-orm';
import { appSettingTable, agentTable } from '@server/database/schema';
import type {
  EngineSettings,
  FeishuAdapterInfo,
  NotifyPrefs,
  SavedViewInfo,
} from '@shared/api.interface';
import { DEFAULT_ADAPTERS, DEFAULT_ENGINE, SETTINGS_KEY_ENGINE } from './console.constants';
import { asRecord, asStringArray } from './console.util';

export interface EnginePatch {
  admissionThreshold?: number;
  routeWeights?: { capability?: number; success?: number; capacity?: number };
  slaHours?: { default?: number; highRisk?: number };
  feishuWebhook?: string;
  feishuStatus?: 'pending' | 'configured';
  adapters?: FeishuAdapterInfo[];
}

@Injectable()
export class SettingsService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async getRaw(key: string): Promise<unknown> {
    const rows = await this.db
      .select()
      .from(appSettingTable)
      .where(eq(appSettingTable.key, key))
      .limit(1);
    return rows[0]?.value;
  }

  async setRaw(key: string, value: unknown): Promise<void> {
    await this.db
      .insert(appSettingTable)
      .values({ key, value })
      .onConflictDoUpdate({
        target: appSettingTable.key,
        set: { value, updatedAt: new Date() },
      });
  }

  async getEngine(): Promise<EngineSettings> {
    const raw = asRecord(await this.getRaw(SETTINGS_KEY_ENGINE));
    const weights = asRecord(raw.routeWeights);
    const sla = asRecord(raw.slaHours);
    const savedAdapters = Array.isArray(raw.adapters) ? raw.adapters : [];
    const adapters: FeishuAdapterInfo[] = DEFAULT_ADAPTERS.map((def) => {
      const found = savedAdapters.find((a) => asRecord(a).key === def.key);
      if (!found) return { ...def };
      const rec = asRecord(found);
      return {
        ...def,
        status: rec.status === 'configured' ? 'configured' : 'pending',
        config: typeof rec.config === 'string' ? rec.config : '',
      };
    });
    const num = (v: unknown, fallback: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return {
      admissionThreshold: num(raw.admissionThreshold, DEFAULT_ENGINE.admissionThreshold),
      routeWeights: {
        capability: num(weights.capability, DEFAULT_ENGINE.routeWeights.capability),
        success: num(weights.success, DEFAULT_ENGINE.routeWeights.success),
        capacity: num(weights.capacity, DEFAULT_ENGINE.routeWeights.capacity),
      },
      slaHours: {
        default: num(sla.default, DEFAULT_ENGINE.slaHours.default),
        highRisk: num(sla.highRisk, DEFAULT_ENGINE.slaHours.highRisk),
      },
      feishuWebhook: typeof raw.feishuWebhook === 'string' ? raw.feishuWebhook : '',
      feishuStatus: raw.feishuStatus === 'configured' ? 'configured' : 'pending',
      adapters,
    };
  }

  async updateEngine(patch: EnginePatch): Promise<EngineSettings> {
    const current = await this.getEngine();
    const next: EngineSettings = {
      ...current,
      routeWeights: { ...current.routeWeights },
      slaHours: { ...current.slaHours },
      adapters: current.adapters,
    };
    if (patch.admissionThreshold !== undefined) {
      if (
        typeof patch.admissionThreshold !== 'number' ||
        !Number.isFinite(patch.admissionThreshold) ||
        patch.admissionThreshold < 0 ||
        patch.admissionThreshold > 100
      ) {
        throw new BadRequestException('准入阈值需在 0-100 之间');
      }
      next.admissionThreshold = patch.admissionThreshold;
    }
    if (patch.routeWeights) {
      const merged = { ...next.routeWeights, ...patch.routeWeights };
      const values = [merged.capability, merged.success, merged.capacity];
      if (values.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
        throw new BadRequestException('路由权重需为非负数');
      }
      if (merged.capability + merged.success + merged.capacity <= 0) {
        throw new BadRequestException('路由权重之和需大于 0');
      }
      next.routeWeights = merged;
    }
    if (patch.slaHours) {
      const merged = { ...next.slaHours, ...patch.slaHours };
      if (
        typeof merged.default !== 'number' ||
        typeof merged.highRisk !== 'number' ||
        merged.default < 1 ||
        merged.highRisk < 1 ||
        merged.default > 720 ||
        merged.highRisk > 720
      ) {
        throw new BadRequestException('SLA 小时数需在 1-720 之间');
      }
      next.slaHours = merged;
    }
    if (patch.feishuWebhook !== undefined) {
      next.feishuWebhook = String(patch.feishuWebhook).trim();
    }
    if (patch.feishuStatus !== undefined) {
      next.feishuStatus = patch.feishuStatus === 'configured' ? 'configured' : 'pending';
    }
    if (patch.adapters) {
      next.adapters = current.adapters.map((adapter) => {
        const incoming = patch.adapters?.find((a) => a.key === adapter.key);
        if (!incoming) return adapter;
        return {
          ...adapter,
          status: incoming.status === 'configured' ? 'configured' : 'pending',
          config: typeof incoming.config === 'string' ? incoming.config.trim() : '',
        };
      });
    }
    await this.setRaw(SETTINGS_KEY_ENGINE, next);
    if (patch.admissionThreshold !== undefined) {
      const listed = await this.db
        .select()
        .from(agentTable)
        .where(eq(agentTable.status, 'listed'));
      for (const agent of listed) {
        if (agent.admissionScore === null || agent.admissionScore < next.admissionThreshold) {
          await this.db
            .update(agentTable)
            .set({ status: 'unlisted', updatedAt: new Date() })
            .where(eq(agentTable.id, agent.id));
        }
      }
    }
    return next;
  }

  async getNotifyPrefs(memberId: string): Promise<NotifyPrefs> {
    const raw = asRecord(await this.getRaw(`notify:${memberId}`));
    return {
      onApproval: raw.onApproval !== false,
      onReject: raw.onReject !== false,
      onOverdue: raw.onOverdue !== false,
      onAccept: raw.onAccept !== false,
    };
  }

  async updateNotifyPrefs(memberId: string, patch: Partial<NotifyPrefs>): Promise<NotifyPrefs> {
    const current = await this.getNotifyPrefs(memberId);
    const next: NotifyPrefs = {
      onApproval: patch.onApproval ?? current.onApproval,
      onReject: patch.onReject ?? current.onReject,
      onOverdue: patch.onOverdue ?? current.onOverdue,
      onAccept: patch.onAccept ?? current.onAccept,
    };
    await this.setRaw(`notify:${memberId}`, next);
    return next;
  }

  async getSavedViews(memberId: string): Promise<SavedViewInfo[]> {
    const raw = await this.getRaw(`views:${memberId}`);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((v) => v && typeof v === 'object')
      .map((v) => {
        const rec = asRecord(v);
        return {
          id: typeof rec.id === 'string' ? rec.id : '',
          name: typeof rec.name === 'string' ? rec.name : '',
          view: typeof rec.view === 'string' ? rec.view : 'board',
          status: typeof rec.status === 'string' ? rec.status : '',
          domainKey: typeof rec.domainKey === 'string' ? rec.domainKey : '',
          assigneeType: typeof rec.assigneeType === 'string' ? rec.assigneeType : '',
        };
      })
      .filter((v) => v.id && v.name);
  }

  async saveViews(memberId: string, views: SavedViewInfo[]): Promise<SavedViewInfo[]> {
    await this.setRaw(`views:${memberId}`, views);
    return views;
  }

  async getInboxReadAt(memberId: string): Promise<string | null> {
    const raw = asRecord(await this.getRaw(`inbox_read:${memberId}`));
    return typeof raw.at === 'string' ? raw.at : null;
  }

  async markInboxRead(memberId: string): Promise<string> {
    const at = new Date().toISOString();
    await this.setRaw(`inbox_read:${memberId}`, { at });
    return at;
  }

  async rawJson(key: string): Promise<unknown> {
    return this.getRaw(key);
  }
}

export function normalizeKeywords(value: unknown): string[] {
  return asStringArray(value)
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

export const __sqlHelper = sql;

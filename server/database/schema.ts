/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, uniqueIndex, uuid, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const chatMessage = pgTable("chat_message", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: varchar("user_id", { length: 128 }).notNull(),
  role: varchar("role", { length: 16 }).notNull().default('user'),
  content: text("content").notNull(),
  chainId: uuid("chain_id"),
  /**
   * @type { [key: string]: unknown }
   */
  meta: jsonb("meta").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_chat_user").on(table.userId),
]);

export const appSetting = pgTable("app_setting", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  /**
   * @type { [key: string]: unknown }
   */
  value: jsonb("value").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("app_setting_key_key").on(table.key),
]);

export const automation = pgTable("automation", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  triggerType: varchar("trigger_type", { length: 32 }).notNull().default('event'),
  enabled: boolean("enabled").notNull().default(true),
  /**
   * @type { [key: string]: unknown }
   */
  config: jsonb("config").notNull().default('{}'),
  runCount: integer("run_count").notNull().default(0),
  lastRunAt: customTimestamptz("last_run_at", { precision: 3 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("automation_key_key").on(table.key),
]);

export const activity = pgTable("activity", {
  id: uuid("id").primaryKey().defaultRandom(),
  chainId: uuid("chain_id"),
  issueId: uuid("issue_id"),
  actorType: varchar("actor_type", { length: 16 }).notNull().default('human'),
  actorName: varchar("actor_name", { length: 100 }).notNull().default('系统'),
  action: varchar("action", { length: 64 }).notNull(),
  detail: text("detail"),
  /**
   * @type { [key: string]: unknown }
   */
  meta: jsonb("meta").notNull().default('{}'),
  /**
   * @type string[]
   */
  mentions: jsonb("mentions").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_activity_chain").on(table.chainId),
  index("idx_activity_issue").on(table.issueId),
]);

export const approval = pgTable("approval", {
  id: uuid("id").primaryKey().defaultRandom(),
  issueId: uuid("issue_id").notNull(),
  chainId: uuid("chain_id").notNull(),
  level: varchar("level", { length: 16 }).notNull().default('leader'),
  status: varchar("status", { length: 16 }).notNull().default('pending'),
  approverMemberId: uuid("approver_member_id"),
  comment: text("comment"),
  decidedAt: customTimestamptz("decided_at", { precision: 3 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_approval_issue").on(table.issueId),
  index("idx_approval_status").on(table.status),
]);

export const issue = pgTable("issue", {
  id: uuid("id").primaryKey().defaultRandom(),
  chainId: uuid("chain_id").notNull(),
  seq: integer("seq").notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  title: varchar("title", { length: 300 }).notNull(),
  description: text("description"),
  domainKey: varchar("domain_key", { length: 64 }).notNull(),
  assigneeType: varchar("assignee_type", { length: 16 }),
  assigneeAgentId: uuid("assignee_agent_id"),
  assigneeMemberId: uuid("assignee_member_id"),
  deciderMemberId: uuid("decider_member_id"),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  approvalLevel: integer("approval_level").notNull().default(0),
  blocked: boolean("blocked").notNull().default(false),
  /**
   * @type string[]
   */
  dependsOn: jsonb("depends_on").notNull().default('[]'),
  /**
   * @type { key: string, name: string, value: string, link: string, submittedAt: string, submittedBy: string }[]
   */
  credentials: jsonb("credentials").notNull().default('[]'),
  /**
   * @type { key: string, name: string, hint: string }[]
   */
  credentialsRequired: jsonb("credentials_required").notNull().default('[]'),
  /**
   * @type { total: number, capability: number, success: number, capacity: number, reason: string }
   */
  routeScore: jsonb("route_score"),
  rejectionReason: text("rejection_reason"),
  slaDueAt: customTimestamptz("sla_due_at", { precision: 3 }),
  startedAt: customTimestamptz("started_at", { precision: 3 }),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  domainChangedAt: customTimestamptz("domain_changed_at", { precision: 3 }),
  /**
   * @type string[]
   */
  credentialsDisabled: jsonb("credentials_disabled").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_issue_chain").on(table.chainId),
  index("idx_issue_status").on(table.status),
  index("idx_issue_assignee_member").on(table.assigneeMemberId),
  uniqueIndex("idx_issue_code").on(table.code),
]);

export const chain = pgTable("chain", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  title: varchar("title", { length: 300 }).notNull(),
  description: text("description"),
  requesterId: uuid("requester_id"),
  requesterUserId: varchar("requester_user_id", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default('active'),
  source: varchar("source", { length: 32 }).notNull().default('manual'),
  slaDueAt: customTimestamptz("sla_due_at", { precision: 3 }),
  deliveredAt: customTimestamptz("delivered_at", { precision: 3 }),
  acceptedAt: customTimestamptz("accepted_at", { precision: 3 }),
  closedAt: customTimestamptz("closed_at", { precision: 3 }),
  conclusion: text("conclusion"),
  /**
   * @type { name: string, url: string, note: string }[]
   */
  evidence: jsonb("evidence").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("chain_code_key").on(table.code),
  index("idx_chain_status").on(table.status),
  index("idx_chain_requester").on(table.requesterId),
]);

export const domainConfig = pgTable("domain_config", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  highRisk: boolean("high_risk").notNull().default(false),
  /**
   * @type { key: string, name: string, hint: string }[]
   */
  credentials: jsonb("credentials").notNull().default('[]'),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  slaHours: integer("sla_hours").notNull().default(48),
  /**
   * @type string[]
   */
  keywords: jsonb("keywords").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("domain_config_key_key").on(table.key),
]);

export const skill = pgTable("skill", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull(),
  domainKey: varchar("domain_key", { length: 64 }),
  description: text("description"),
  content: text("content"),
  /**
   * @type string[]
   */
  agentIds: jsonb("agent_ids").notNull().default('[]'),
  version: integer("version").notNull().default(1),
  refCount: integer("ref_count").notNull().default(0),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

export const agent = pgTable("agent", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull(),
  /**
   * @type string[]
   */
  domains: jsonb("domains").notNull().default('[]'),
  /**
   * @type string[]
   */
  tags: jsonb("tags").notNull().default('[]'),
  repoUrl: text("repo_url"),
  entryCmd: varchar("entry_cmd", { length: 200 }),
  assertions: integer("assertions"),
  runs: integer("runs"),
  nodes: integer("nodes"),
  maintainer: varchar("maintainer", { length: 100 }),
  admissionScore: doublePrecision("admission_score"),
  hardGate: text("hard_gate"),
  status: varchar("status", { length: 32 }).notNull().default('unlisted'),
  summary: text("summary"),
  constitution: text("constitution"),
  workflowText: text("workflow_text"),
  profileVersion: integer("profile_version").notNull().default(1),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_agent_status").on(table.status),
]);

export const agentMemory = pgTable("agent_memory", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull(),
  kind: varchar("kind", { length: 32 }).notNull().default('memory'),
  title: varchar("title", { length: 200 }).notNull(),
  content: text("content").notNull().default(''),
  sourceIssueId: uuid("source_issue_id"),
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("idx_agent_memory_agent").on(table.agentId),
]);

export const member = pgTable("member", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: varchar("user_id", { length: 128 }).unique(),
  name: varchar("name", { length: 100 }).notNull(),
  role: varchar("role", { length: 32 }).notNull().default('requester'),
  title: varchar("title", { length: 100 }),
  /**
   * @type string[]
   */
  domains: jsonb("domains").notNull().default('[]'),
  capacity: integer("capacity").notNull().default(5),
  load: integer("load").notNull().default(0),
  cases: integer("cases").notNull().default(0),
  success: integer("success").notNull().default(0),
  /**
   * @type string[]
   */
  authorizedActions: jsonb("authorized_actions").notNull().default('[]'),
  isDemo: boolean("is_demo").notNull().default(false),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_member_user_id").on(table.userId),
  index("idx_member_role").on(table.role),
]);

// table aliases
export const activityTable = activity;
export const agentTable = agent;
export const agentMemoryTable = agentMemory;
export const appSettingTable = appSetting;
export const approvalTable = approval;
export const automationTable = automation;
export const chainTable = chain;
export const chatMessageTable = chatMessage;
export const domainConfigTable = domainConfig;
export const issueTable = issue;
export const memberTable = member;
export const skillTable = skill;

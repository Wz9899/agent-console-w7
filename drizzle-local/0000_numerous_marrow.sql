CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid,
	"issue_id" uuid,
	"actor_type" varchar(16) DEFAULT 'human' NOT NULL,
	"actor_name" varchar(100) DEFAULT '系统' NOT NULL,
	"action" varchar(64) NOT NULL,
	"detail" text,
	"meta" jsonb DEFAULT '{}' NOT NULL,
	"mentions" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "agent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"domains" jsonb DEFAULT '[]' NOT NULL,
	"tags" jsonb DEFAULT '[]' NOT NULL,
	"repo_url" text,
	"entry_cmd" varchar(200),
	"assertions" integer,
	"runs" integer,
	"nodes" integer,
	"maintainer" varchar(100),
	"admission_score" double precision,
	"hard_gate" text,
	"status" varchar(32) DEFAULT 'unlisted' NOT NULL,
	"summary" text,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "app_setting" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"value" jsonb DEFAULT '{}' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "app_setting_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "approval" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"chain_id" uuid NOT NULL,
	"level" varchar(16) DEFAULT 'leader' NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"approver_member_id" uuid,
	"comment" text,
	"decided_at" timestamptz (3),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "automation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"trigger_type" varchar(32) DEFAULT 'event' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"config" jsonb DEFAULT '{}' NOT NULL,
	"run_count" integer DEFAULT 0 NOT NULL,
	"last_run_at" timestamptz (3),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "automation_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "chain" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(32) NOT NULL,
	"title" varchar(300) NOT NULL,
	"description" text,
	"requester_id" uuid,
	"requester_user_id" varchar(128),
	"status" varchar(32) DEFAULT 'active' NOT NULL,
	"source" varchar(32) DEFAULT 'manual' NOT NULL,
	"sla_due_at" timestamptz (3),
	"delivered_at" timestamptz (3),
	"accepted_at" timestamptz (3),
	"closed_at" timestamptz (3),
	"conclusion" text,
	"evidence" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "chain_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "chat_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar(128) NOT NULL,
	"role" varchar(16) DEFAULT 'user' NOT NULL,
	"content" text NOT NULL,
	"chain_id" uuid,
	"meta" jsonb DEFAULT '{}' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "domain_config" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"high_risk" boolean DEFAULT false NOT NULL,
	"credentials" jsonb DEFAULT '[]' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"sla_hours" integer DEFAULT 48 NOT NULL,
	"keywords" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "domain_config_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "issue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"code" varchar(32) NOT NULL,
	"title" varchar(300) NOT NULL,
	"description" text,
	"domain_key" varchar(64) NOT NULL,
	"assignee_type" varchar(16),
	"assignee_agent_id" uuid,
	"assignee_member_id" uuid,
	"decider_member_id" uuid,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"requires_approval" boolean DEFAULT false NOT NULL,
	"approval_level" integer DEFAULT 0 NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"depends_on" jsonb DEFAULT '[]' NOT NULL,
	"credentials" jsonb DEFAULT '[]' NOT NULL,
	"credentials_required" jsonb DEFAULT '[]' NOT NULL,
	"route_score" jsonb,
	"rejection_reason" text,
	"sla_due_at" timestamptz (3),
	"started_at" timestamptz (3),
	"completed_at" timestamptz (3),
	"domain_changed_at" timestamptz (3),
	"credentials_disabled" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "issue_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar(128),
	"name" varchar(100) NOT NULL,
	"role" varchar(32) DEFAULT 'requester' NOT NULL,
	"title" varchar(100),
	"domains" jsonb DEFAULT '[]' NOT NULL,
	"capacity" integer DEFAULT 5 NOT NULL,
	"load" integer DEFAULT 0 NOT NULL,
	"cases" integer DEFAULT 0 NOT NULL,
	"success" integer DEFAULT 0 NOT NULL,
	"authorized_actions" jsonb DEFAULT '[]' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "member_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "skill" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"domain_key" varchar(64),
	"description" text,
	"content" text,
	"agent_ids" jsonb DEFAULT '[]' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"ref_count" integer DEFAULT 0 NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE INDEX "idx_activity_chain" ON "activity" USING btree ("chain_id");--> statement-breakpoint
CREATE INDEX "idx_activity_issue" ON "activity" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "idx_agent_status" ON "agent" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "app_setting_key_key" ON "app_setting" USING btree ("key");--> statement-breakpoint
CREATE INDEX "idx_approval_issue" ON "approval" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "idx_approval_status" ON "approval" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "automation_key_key" ON "automation" USING btree ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_code_key" ON "chain" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_chain_status" ON "chain" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_chain_requester" ON "chain" USING btree ("requester_id");--> statement-breakpoint
CREATE INDEX "idx_chat_user" ON "chat_message" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_config_key_key" ON "domain_config" USING btree ("key");--> statement-breakpoint
CREATE INDEX "idx_issue_chain" ON "issue" USING btree ("chain_id");--> statement-breakpoint
CREATE INDEX "idx_issue_status" ON "issue" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_issue_assignee_member" ON "issue" USING btree ("assignee_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_issue_code" ON "issue" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_member_user_id" ON "member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_member_role" ON "member" USING btree ("role");
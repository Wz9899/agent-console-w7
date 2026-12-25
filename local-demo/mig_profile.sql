ALTER TABLE agent ADD COLUMN IF NOT EXISTS constitution text;
ALTER TABLE agent ADD COLUMN IF NOT EXISTS workflow_text text;
ALTER TABLE agent ADD COLUMN IF NOT EXISTS profile_version integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS agent_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL,
  kind varchar(32) NOT NULL DEFAULT 'memory',
  title varchar(200) NOT NULL,
  content text NOT NULL DEFAULT '',
  source_issue_id uuid,
  _created_at timestamptz (3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_agent_memory_agent ON agent_memory (agent_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON agent_memory TO "authenticated_", "service_role_";

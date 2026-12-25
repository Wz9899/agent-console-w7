# 智能体员工化改造（本次新增）

把 8 位组员的周作业（W4 手写 Agent Loop / W5 RAG / W6 Workflow Graph）接成能被平台派活的"智能体员工"。
平台只负责调度、分配、验收；活由每个 agent 按自己那套宪法、工作流和技能去干。

## 1. 统一调用层 `agent_hub/`

- `manifest.json`：23 条作业入口（`<owner>_w4|w5|w6` → 适配器 + 入口文件）
- `hub.py`：子进程调用，统一返回 `{agent, ok, answer, meta, elapsed_ms}`；可选第 3 个参数是记忆文本
- `adapters/w4.py|w5.py|w6.py`：各人作业的适配器（部分需要把绝对路径改成自己的目录）
- `selftest.py`：23 条本地实跑（62.6s 全通过）
- `.env`（**不入库**）：`API_KEY` / `BASE_URL` / `MODEL`，`load_env()` 会展开成 `LLM_API_KEY` 等变量

已知限制：
- `adapters/*.py` 里写的是本机绝对路径，换机器要先改路径
- 解文豪 W5/W6 的构造函数签名和线上 `agent_loop.py` 对不上，`patches/xiewenhao_v2` 是反推写的兼容层，**不是他本人的提交物**

## 2. 一键执行

`POST /api/issues/:id/run-agent` → `AgentRunnerService` → 按 `entry_cmd` 里的 `hub.py <key>` 找入口 → 跑完把答案写进该环全部必填凭证 → 过门禁 → 回放记 `agent_run`。
前端入口：环节详情页「让智能体执行」。

## 3. 人工验收

智能体交完凭证不再自动收口，状态挂 `waiting_acceptance`（待验收）；组长/管理员在 `POST /api/issues/:id/accept` 点通过（→ `done`）或写原因退回（→ `rework`）。

## 4. 智能体档案与记忆

- 表：`agent` 新增 `constitution` / `workflow_text` / `profile_version`；新表 `agent_memory`（kind: `memory` | `refactor`）
- 接口：`GET /api/agents/:id/profile`、`POST /api/agents/:id/memory`、`POST /api/agents/:id/skills/:skillId`、`GET /api/skill-options`、`POST /api/agents/:id/compare`
- 页面：智能体详情页「智能体档案」——宪法、工作流、版本、关联技能、进化时间线；没有沉淀的项标「规划中」
- 记忆生效：跑活时取最近 3 条记忆拼进问题文本（23 个入口不用改）；「跑两遍对比」同一道题不带记忆 / 带记忆各跑一次
- 限制：没有向量检索；记忆冲突未处理

## 本地演示数据

`local-demo/*.sql`：建表增量、7 个业务域 + 演示域、23 条 agent 落库、7 个代表的宪法/工作流。

```bash
docker exec -i agent-console-pg psql -U app -d agent_console < local-demo/mig_profile.sql
docker exec -i agent-console-pg psql -U app -d agent_console < local-demo/setup_domains.sql
docker exec -i agent-console-pg psql -U app -d agent_console < local-demo/seed_profile.sql
```

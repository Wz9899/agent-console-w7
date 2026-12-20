# 智能体总台 · AGENTS.md

## 应用概览
人类员工与智能体混编工作的项目管理平台（对标 Multica）。一句话诉求 → 规则版拆链 → 有依赖的环节（工单）→ 路由指派（人/agent/人机协同）→ 凭证门禁 → 审批 → 成品回传签收 → 可回放。多人共用同一份数据与同一条流程。

## 数据边界
- 全栈应用，PostgreSQL（PG_DATABASE）存储全部业务数据（11 张表，见 `server/database/schema.ts`）。所有角色共用后端接口，服务端按角色校验数据范围与操作权限。
- 业务角色：`requester`（提单人，只能看自己提的链）/ `engineer`（工程师，看派给自己的）/ `leader`（组长，能审批、看本组域相关链）/ `admin`（管理员，全部权限）。角色来源：`member` 表按登录 `req.userContext.userId` 绑定；新登录用户首次访问自动建成员（库中无真实用户时设为 admin，之后新用户默认 requester）。前端按钮按 `permissions` 隐藏，服务端同时校验。

## 后端架构
- 单模块 `server/modules/console/`（注册在 `app.module.ts`，位于 ViewModule 之前）：
  - `console.module.ts`、`console.constants.ts`（错误文案/默认值）
  - `console-auth.service.ts`：按 `userContext.userId` 解析当前成员与权限，角色范围过滤
  - `settings.service.ts`：engine 设置（准入阈值/路由权重/SLA/飞书 webhook）读写
  - `route.service.ts`：路由打分（能力 + 成功率 + 余量，真实计算）、资格判定、人机协同推导
  - `chain.service.ts`：一句话规则拆链、建链、链查询与范围过滤、签收、返工级联
  - `issue.service.ts`：指派的真校验、凭证门禁、状态流转与交接、审批两级、验收、下游解锁
  - `report.service.ts`：报表聚合（上架率/按时收口率/平均收口时长/域分布/负荷/SLA 逾期）
  - `gate-ledger.service.ts`：只读门禁拦截台账，从 `activity` 的退回/补齐事件推导记录，并合并 `app_setting` 中 `gate_ledger_history_samples` 两条历史样本；接口 `GET /api/reports/gate-ledger`，不提供写操作
  - `console-query.service.ts`：成员、能力目录、技能、域、自动化、登录收件箱、聊天
  - 控制器：`me.controller.ts`、`chains.controller.ts`、`issues.controller.ts`、`directory.controller.ts`（team/agents/skills/domains）、`settings.controller.ts`、`inbox.controller.ts`、`chat.controller.ts`、`automations.controller.ts`、`reports.controller.ts`、`search.controller.ts`
- 路由前缀 `/api`；全部接口 `@NeedLogin()`（类级）；写操作按角色与归属校验，越权抛 `ForbiddenException`，非法状态 `BadRequestException`，冲突 `ConflictException`。
- 固定取值（角色/状态/类型）统一从 `@shared/api.interface` 导入。
- 准入分与硬闸三验由 `shared/scoring.ts` 共享纯函数实时计算；总览接口返回 `todayPending` / `slaOverdue` 真实指标；`POST /api/inbox/batch` 支持审批通过/驳回、签收、标记已处理；批量作废 `batchStatus` 支持 `cancel`。
- 所有状态变化写 `activity`（回放时间线）；自动化开关真实生效（`status_handoff` 控制自动交接、`approval_writeback` 控制审批回写链、`sla_overdue` 由运行扫描触发、`new_request_chain` 控制飞书/聊天新诉求自动建链）。
- `chain-parser.ts` 返回每环 `matchedKeywords` 用于试拆解释；`shared/credential-guide.ts` 统一凭证填写说明与校验，`issue.service.ts` 凭证门禁复用同一校验。
- 接入服务 `onboarding.service.ts`：三验结论与分池由服务端按仓库/实现/入口推导，不信任导入的 verdict；待补权限按缺失原因归为 A/B/C 并附补齐动作；复核通过的直接接入记录写入 `三验通过` 标签可上架派活，只能登记记录写入 `未验证` 标签且状态 unlisted；路由与指派接口均拒绝未验证记录，三验通过记录可绕过空准入分门槛。
- 建链与环节服务：建链带 `clientRequestId` 事务幂等，重复提交返回同一条链；环节处于待分派或执行中可手动指派/改派，候选集过滤未上架智能体；管理员可查询全部已上架 agent 并跨域指派（回放留痕）；管理员/组长可编辑环节标题、域与前置依赖（按依赖图拒绝成环，改域后按新域默认 + 环节已配凭证重合并并记录 `domainChangedAt` 与域变更回放）；继承的域默认凭证可在环节级按 key 停用/启用，门禁按停用后合并结果执行并记回放。

## 前端架构
- 路由（`client/src/app.tsx`）：`/` 跨域总览（静态首屏 import）；`/inbox`、`/work`、`/chains/:id`、`/chains/:id/handover` 交接一屏、`/panorama` 链全景图、`/issues/:id`、`/team`、`/team/member/:id`、`/team/agent/:id`、`/agents` 能力目录、`/onboarding` 批量接入、`/skills`、`/reports`、`/automations`、`/chat`、`/audit`、`/settings`；非首屏全部懒加载 + Skeleton fallback。
- `client/src/api/http.ts`（axiosForBackend 包装 + getErrorMessage）、`console.ts`（全部业务接口封装，含 onboarding / updateMember）。
- 共享展示组件 `client/src/components/console/`：`StatusBadge`、`RoleBadge`、`AgentStatusBadge`、`DomainChip`、`ScoreBar`、`GateBar`、`EmptyState`、`PageHeader`、`Avatar`、`ChatPanel`。
- `Layout.tsx`：左侧深色主导航（收件箱带未读数 / 工作 / 团队 / 能力目录 / 批量接入 / 技能库 / 报表 / 自动化 / 对话 / 回放 / 设置），顶部工作区切换、全局搜索、新建菜单；右下悬浮 Chat。侧栏含四角色只读视角预览（`client/src/components/console/role-preview.tsx`）：仅前端裁剪导航与按钮权限，预览态写请求在 `api/http.ts` 拦截并提示，实际登录账号仍为管理员。非关键收件箱角标查询延后 350ms 启动，避免挤占首屏关键请求。
- 移动端（≤420px）：看板改单列卡片流、表格改卡片列表，`ui/dialog.tsx` 在 `max-sm` 全屏化，导航进抽屉，移动搜索单独一行；长列表使用 `components/console/PaginationBar.tsx` 分页（环节 10/页、团队 10/页、审计 10/页、域 12/页）。
- 批量接入页逐条展示三验结论（代码可公开打开 / 包含真实现 / 有可运行入口）、来源链接、missing 与人工复核上架；待补权限池按 A/B/C 缺失原因分组展示条数与补齐动作，支持筛选与分组分页；外部未接通事实源标「待接入」。智能体档案页展示接入记录的作者、来源、来源链接与缺口。
- 工作页支持看板 / 列表 / 我的 / 按链分组四视图、批量重置 / 指派 / 作废、CSV 导出与分页；新建诉求弹窗含「拆链能力说明 / 试拆」入口、规则对照样例与现场命中关键词结果，并支持增删环节、前置依赖成环提示与幂等提交；顶部新建菜单的智能体/技能深链会读取 `?new=1` 自动打开新建弹窗。环节详情支持待分派/执行中手动指派或改派（展示准入分与能力/成功率/余量理由，未上架智能体不进候选集）；管理员可勾选「显示全部已上架 agent」查看并指派跨域候选（卡片标注未声明覆盖此域）；管理员/组长可通过「编辑环节」修改标题、域与前置依赖（同链依赖图校验，已收口状态不回退并显示域变更时间）；支持编辑环节级凭证要求（人工上传、必填项清单、合格标准、反面例子，域级配置默认继承），并可在凭证门禁直接停用/启用继承的域默认凭证，查看已停用清单。团队页为成员 + 智能体统一列表（移动端卡片 + 分页）；设置页含「角色与成员」维护与域列表分页；审计展开可见路由候选集与得分明细（移动端卡片）；批量接入按三档 verdict 分池（可直接接入 / 只能登记 / 待补权限，后两者分别标「未验证」「待接入」）。所有路由页均提供同构骨架、错误重试、带引导动作的空态与写操作后 toast + 缓存刷新。
- 三个只读工作视图：`/panorama` 链全景图默认 CH-0008，左→右 DAG（节点=环节、边=前置依赖），展示七种状态色、承接方、凭证 x/y、停留时长、卡点红描边与「卡在此处」、预计收口时间、返工 cascaded 虚线半透明节点（title 悬浮原因），点击节点进环节详情；`/chains/:id/handover` 交接一屏按五区块输出当前状态、等待链、当前/历史退回、版本作废与下一候选动作，支持当前状态与最新返工/退回记录时刻切换（从活动回放只读重放）；报表页追加第 9 项门禁拦截台账（筛选/排序/汇总/历史样本「待补」），链详情顶部提供「交接给同事」和带 `ledgerChain` 的「门禁台账」入口。
- 数据用 `@tanstack/react-query`（useQuery / useMutation，mutation 均 `retry: false`）。禁止 mock。

## 设计规范

### 场景约束
- 产品定位：研发与交付团队用它把一句诉求接成可追踪、可门禁、可回放的工单链，用起来像车间里的派工看板与工单夹，而不是又一个蓝白后台表单。
- 应用类型：业务工具；判定理由：多人协作、批量处理、状态长期累积、高信息密度。
- 使用者与场合：提单人、工程师、组长、管理员，工位上长时间操作（桌面 1440 宽）与手机随时查看处理；界面只写完成任务需要的信息。
- 视觉主角：工作看板的环节列与每张工单卡上的「状态 + 凭证门禁 + 承接方」。
- 信息密度：高，密而有序；表格化、等宽数字、紧凑行高。
- 导航结构：全局侧栏（深色），选择理由：并列业务模块多（收件箱/工作/团队/自动化/设置）需持续导航；移动端收成抽屉。
- 首屏脑暴：先看收件箱待办与未读数 → 接着进工作看板处理环节；候选 A 收件箱列表为主 + 右侧待办摘要；候选 B 工作看板为主；选定 A（按规格导航顺序「收件箱」为首），工作看板作第二落点。
- 设计语域与色系：语域五种（纸面工单 / 深舱调度台 / 白盘控制室 / 凭证档案夹 / 车间看板）；色系五种（朱砂红 / 黄绿 / 湖青 / 紫靛 / 石墨黑）；去掉：纸面工单（与白卡默认长相接近）、深舱调度台（手机端大面积深色压迫）；最终组合按抽签结果。
- 选案记录：语域抽签 `{"kind":"layout-draw-v1","draw":"register","surface":"/","seed":"757ba66c213c83252a5f73bb63349a86","choice":"车间看板"}`；色系抽签 `{"kind":"layout-draw-v1","draw":"palette","surface":"/","seed":"757ba66c213c83252a5f73bb63349a86","choice":"朱砂红"}`；布局取候选 A（信息顺序明确，无抽签冲突）。
- 工作面板：无固定常驻辅助面板；PC 看板横向滚动列，移动端看板列横向滑动/列表切换。
- 用户风格原话：无。
- 应用身份：展示；理由：多模块持续导航需要识别应用；位置为侧栏顶部品牌区，使用 `useAppInfo()` 的 `appName`（应用名称即「智能体总台」）。

### 视觉方向：车间看板·朱砂章
（方向名仅内部代号，不出现在界面）
- 配色取舍：主色朱砂红取自车间工单的盖章与警示色；底色为暖灰水泥地；侧栏为墨黑钢架。
- 设计承诺：最大表面为内容区暖灰底 `hsl(38 18% 95%)`（约 75% 首屏）+ 白色工单卡；标题 Space Grotesk + Noto Sans SC 700，工单号/分数用 JetBrains Mono；独特设计：工单号铭牌 `.code-plate`（墨黑底、等宽、左侧朱砂红缺口条）+ 凭证闸条 `.gate-seg`（分段小格表示每项凭证有无）；吸引注意色：朱砂红 `hsl(8 76% 47%)` 只用于主操作、选中态、逾期/退回强调。
- 对照检查：换同类需求会原样写的蓝白卡片/渐变被改掉；改用墨黑侧栏 + 暖灰底 + 朱砂红章 + 等宽铭牌。

| 项 | 取值 | 用途 | 出处 |
|---|---|---|---|
| 背景 | hsl(38 18% 95%) | 页面底色 | 车间水泥地 |
| 卡片 | hsl(40 26% 99%) | 工单卡/面板 | 工单纸面 |
| 正文 | hsl(24 12% 14%) | 文字 | 墨色 |
| 主色 | hsl(8 76% 47%) | 主操作、选中、当前导航 | 朱砂章 |
| 强调 | hsl(36 92% 44%) | 高风险/待审批点缀 | 警示黄 |
| 边框 | hsl(30 12% 78%) | 分隔线、输入框 | 钢架描边 |
| 语义色 | 退回/逾期 hsl(2 72% 48%) / 预警 hsl(36 92% 44%) / 完成 hsl(152 50% 32%) / 信息 hsl(205 65% 40%) | 状态标签 | |
| 字体 | 标题 Space Grotesk + Noto Sans SC / 正文 Noto Sans SC / 数字 JetBrains Mono | | |
| 圆角 | 4px | 全局 | |
| 阴影 | 仅浮层与卡片轻阴影 | | |
| 图标线宽 | 1.75px | 全应用统一 | |
| 字号阶梯 | 11 / 12 / 13 / 14 / 18 / 24px | 辅助 / 表格 / 正文 / 小标题 / 区块 / 页标题 | |
| 点睛样式 | `.code-plate` 工单铭牌；`.gate-seg` 凭证闸条 | 工单卡与详情 | |
| 动效 | 入场 rise / 面板淡入位移 0.2s / 悬停底色加深或上浮、选中主色浅底+左边框 | | |
| 配图风格 | 无 | 业务工具不配装饰图 | |

### 间距
- 页面内容区 padding：桌面 24px，移动 16px；区块间距 16px；卡片内边距 12–16px 统一档；并列元素 gap 12px。

### 页面实现约束
- 颜色、字体、圆角只用 tailwind-theme.css 变量与 index.css 全局类；状态色用 `--status-*` 变量。
- 编号/分数/日期用 `.tnum`；页面主标题用 `.font-display`；`.code-plate` 用在工单号；`.gate-seg` 用在凭证闸。
- 悬停：卡片/按钮悬停至少变化两样（底色加深 + 边框主色，或轻微上浮+阴影）；表格/列表行悬停只加深底色；选中态主色浅底 + 左侧主色条。
- 过渡 0.15–0.3s，尊重 `prefers-reduced-motion`。
- 圆角只用 `--radius` 派生档（4/6/8px），标签/头像 rounded-full。
- 界面不写数据存储位置、运营核对方式等说明性文案；规则拆链处必须标注「规则版拆解，未接模型」；示例画像标注「示例画像」；飞书未接通标注「待接入」。
- 加载态用 Skeleton 同构占位；空态说明原因并给操作入口。

UPDATE agent SET constitution='你是计算助手。规则:①数值必须用工具计算,禁止心算;②工具返回 code 时,阅读 error 与 hint 修正参数重试;③最终答案用一行以 Answer: 开头的结论给出。', workflow_text='五层校验 Loop：输入校验(E5xx) → 调模型 → 工具调用(参数校验/错误码 E1xx) → 输出校验(E4xx) → 落盘 trace；重复调用检测，max_rounds 兜底。' WHERE maintainer='王卓' AND name LIKE '王卓 W4%';
UPDATE agent SET constitution='你是一个可靠、严谨的通用助手，可以调用工具来完成任务。需要实时信息时先调 web_search，不足时 read_url 读正文；回答基于工具返回的真实内容，信息不足就明确说明。', workflow_text='LangGraph ReAct 图：actor → tools → actor / critic(反思) → finalize；enable_plan 时先出计划再逐步执行。' WHERE maintainer='杨琳琳' AND name LIKE '杨琳琳 W6%';
UPDATE agent SET constitution='你是 Android 招聘匹配助手。所有工具只读或草稿性质：读简历只读、查日历只给时段建议、HR 手动指定的面试官优先级最高；最终回答必须说明结论并提示需要 HR 确认。', workflow_text='agent_loop：输入校验 → 循环(模型 → 工具参数校验 → 执行) → 输出校验 check_answer → 终止原因 answered / input_invalid / max_steps。' WHERE maintainer='潘荣耀' AND name LIKE '潘荣耀 W4%';
UPDATE agent SET constitution='你是团队知识问答助手，只能依据团队知识库回答，不允许凭记忆作答。结论必须通过 submit_answer 提交；citations 只能填 search_docs/get_doc 返回过的块 id，编造块号会被打回。', workflow_text='五道闸门 Loop：G1 输入 → 预算闸门 → LLM → G2/G3 工具闸门 → G4 结果闸门 → G5 输出闸门；检索是工具、引用是状态（citations 必须落在本次返回的块 id 内）。' WHERE maintainer='霍飞' AND name LIKE '霍飞 W5%';
UPDATE agent SET constitution='你是 MCU 手表开发智能助手。工作纪律：1. 任何数值计算与单位换算必须调用工具完成，严禁心算；2. 工具返回结果是唯一可信数值来源；3. 回答最后单独一行以 Answer: <结论> 收尾。', workflow_text='AgentLoop：L1 输入校验 → L2 LLM 结构校验 → L3 参数校验 → L4 结果校验；上下文裁剪保留最近 8 条工具消息；max_turns 上限优雅终止。' WHERE maintainer='解文豪' AND name LIKE '解文豪 W4%';
UPDATE agent SET constitution='你是一个固件缺陷根因分析 Agent。请先调查取证再下结论，工具调用控制在 5 次以内；最终必须输出符合 OUTPUT_SCHEMA 的 JSON：{status, root_cause{trigger,mechanism,boundary}, evidence}。', workflow_text='BugFixLoop：输入校验(TASK_SCHEMA) → 调模型 → 工具取证 → 输出校验(OUTPUT_SCHEMA JSON) → 不合格回灌重写(repair) → 收口；预算 max_rounds / max_tool_calls。' WHERE maintainer='李建毅' AND name LIKE '李建毅 W4%';
UPDATE agent SET constitution=NULL, workflow_text='Agent Loop：输入校验 → 循环(调模型 → 有 tool_calls 则执行工具 → 参数校验失败回传模型修正) → 输出校验 → 达最大轮数强制停止。' WHERE maintainer='陈浩然' AND name LIKE '陈浩然 W4%';
INSERT INTO skill (name, description, content, agent_ids, version, ref_count)
SELECT '引用必须带出处', '回答引用知识库内容时，必须标注来源块 id（如 bt-mtu#3），编造出处视为不合格。', '回答引用知识库内容时，必须标注来源块 id（如 bt-mtu#3），编造出处视为不合格。', '[]'::jsonb, 1, 0
WHERE NOT EXISTS (SELECT 1 FROM skill WHERE name='引用必须带出处');
INSERT INTO skill (name, description, content, agent_ids, version, ref_count)
SELECT '工具调用预算', '单轮最多 3 次工具调用，超过就先收口作答，不空转。', '单轮最多 3 次工具调用，超过就先收口作答，不空转。', '[]'::jsonb, 1, 0
WHERE NOT EXISTS (SELECT 1 FROM skill WHERE name='工具调用预算');
INSERT INTO skill (name, description, content, agent_ids, version, ref_count)
SELECT '交付格式', '最终答案最后单独一行以 Answer: <结论> 收尾，先给结论再给依据。', '最终答案最后单独一行以 Answer: <结论> 收尾，先给结论再给依据。', '[]'::jsonb, 1, 0
WHERE NOT EXISTS (SELECT 1 FROM skill WHERE name='交付格式');

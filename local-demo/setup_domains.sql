INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'imaging', '影像画质', '影像画质与相机算法（陈浩然：影像中心-XA影像部-画质组）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["影像", "画质", "相机", "拍照", "ISP"]'::jsonb, 1
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='imaging');
UPDATE agent SET domains='["imaging"]'::jsonb WHERE maintainer='陈浩然';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'imt', '移动终端软件', '移动终端软件与 App 开发（杨琳琳：IMT事业部-软件开发二组）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["应用", "App", "软件", "客户端", "移动端"]'::jsonb, 2
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='imt');
UPDATE agent SET domains='["imt"]'::jsonb WHERE maintainer='杨琳琳';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'newtech', '新技术预研', '新技术预研与原型验证（于永杰、王卓：西安研发中心-研发五部-NewTechnology组）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["预研", "新技术", "原型", "方案", "验证"]'::jsonb, 3
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='newtech');
UPDATE agent SET domains='["newtech"]'::jsonb WHERE maintainer='于永杰';
UPDATE agent SET domains='["newtech"]'::jsonb WHERE maintainer='王卓';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'autocar', '智能汽车', '智能汽车座舱与车机软件（潘荣耀：智能汽车西南研发中心-研发二部-研发六组）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["车机", "座舱", "汽车", "车载", "HMI"]'::jsonb, 4
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='autocar');
UPDATE agent SET domains='["autocar"]'::jsonb WHERE maintainer='潘荣耀';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'bt', '蓝牙协议', '蓝牙协议栈与连接排障（霍飞：蓝牙排障/BLE 文档 RAG 作业）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["蓝牙", "BLE", "GATT", "连接", "断联", "MTU"]'::jsonb, 5
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='bt');
UPDATE agent SET domains='["bt"]'::jsonb WHERE maintainer='霍飞';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'wearable', '穿戴手表应用', '穿戴设备与 MCU 手表应用（解文豪：MCU 手表 loop / 芯片手册 RAG 作业）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["手表", "穿戴", "MCU", "表盘", "固件手册"]'::jsonb, 6
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='wearable');
UPDATE agent SET domains='["wearable"]'::jsonb WHERE maintainer='解文豪';
INSERT INTO domain_config (key, name, description, high_risk, credentials, sla_hours, keywords, sort_order)
SELECT 'firmware', '固件缺陷诊断', '固件缺陷根因分析与知识沉淀（李建毅：BugFixLoop / Cairn 作业）', false, '[{"key": "deliverable", "name": "交付物", "hint": "给出结论与依据", "source": "manual"}]'::jsonb, 48,
       '["固件", "缺陷", "崩溃", "根因", "日志", "RTOS"]'::jsonb, 7
WHERE NOT EXISTS (SELECT 1 FROM domain_config WHERE key='firmware');
UPDATE agent SET domains='["firmware"]'::jsonb WHERE maintainer='李建毅';

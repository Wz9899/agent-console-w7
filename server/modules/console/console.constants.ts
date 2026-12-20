import type { EngineSettings, FeishuAdapterInfo } from '@shared/api.interface';

export const SETTINGS_KEY_ENGINE = 'engine';

export const DEFAULT_ADAPTERS: FeishuAdapterInfo[] = [
  {
    key: 'identity',
    name: '身份层',
    description: '飞书 OAuth 登录 / 账号绑定',
    status: 'pending',
    config: '',
    configHint: '填写飞书自建应用 App ID 及回调地址',
  },
  {
    key: 'entry',
    name: '入口层',
    description: '飞书机器人、表单 webhook 建链，消息卡片回签收',
    status: 'pending',
    config: '',
    configHint: '填写飞书开放平台事件订阅 / 消息卡片回调地址',
  },
  {
    key: 'fact',
    name: '事实层',
    description: 'GitLab / CI / 日志平台 / 测试平台回拉凭证，凭证以接口返回为准',
    status: 'pending',
    config: '',
    configHint: '填写各事实源拉取地址与项目标识（如 gitlab 项目路径）',
  },
  {
    key: 'exit',
    name: '出口层',
    description: 'SLA 汇总推送到飞书群',
    status: 'pending',
    config: '',
    configHint: '填写目标群 webhook 地址',
  },
];

export const DEFAULT_ENGINE: EngineSettings = {
  admissionThreshold: 70,
  routeWeights: { capability: 50, success: 30, capacity: 20 },
  slaHours: { default: 48, highRisk: 24 },
  feishuWebhook: '',
  feishuStatus: 'pending',
  adapters: DEFAULT_ADAPTERS,
};

export const ACTIVE_ISSUE_STATUSES = [
  'in_progress',
  'waiting_approval',
  'waiting_acceptance',
  'rework',
  'rejected',
] as const;

export const AGENT_CAPACITY = 4;

export const REWORK_CASCADE_PREFIX = '上游环节返工，已作废';
export const CREDENTIAL_MISSING_PREFIX = '凭证不全，退回：';
export const APPROVAL_REJECT_PREFIX = '审批驳回：';

export const FEISHU_LINKS = [
  { name: '提单表单', url: 'https://thundersoft.feishu.cn/share/base/shrcnLJXHHguYfTGfwzkxJxulgb' },
  { name: '数据底座多维表格', url: 'https://thundersoft.feishu.cn/base/YbKlbPhMOa8pNgsba9iceIZYnKf' },
  { name: '使用说明', url: 'https://thundersoft.feishu.cn/docx/VHNedwktro2OffxaAKUc6ntRnqd' },
];

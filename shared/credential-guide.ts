import type { CredentialRequirement } from './api.interface';

export interface CredentialGuide {
  fillWhat: string;
  acceptance: string;
  badExample: string;
  placeholder: string;
}

export interface CredentialValidation {
  ok: boolean;
  reason: string;
}

interface CredentialRule extends CredentialGuide {
  check: (value: string) => string;
}

const DEFAULT_GUIDE: CredentialRule = {
  fillWhat: '按凭证名称填写可核验的编号、链接或结论，并补充关键信息。',
  acceptance: '凭证值为必填，至少 4 个字符的可核验信息；链接可选。',
  badExample: '只写“已处理”“见附件”等没有编号、链接或结论的描述。',
  placeholder: '填写编号、链接或关键结论',
  check: (value: string): string =>
    value.length < 4 ? '凭证值至少填写 4 个字符的可核验信息' : '',
};

const CREDENTIAL_RULES: Record<string, CredentialRule> = {
  logcat: {
    fillWhat:
      '填写日志时间段、复现步骤和关键日志片段，例如：2026-12-17 16:30–16:31；复现：连接耳机播放 3 分钟后无声；关键行：A2DP timeout。',
    acceptance: '必填：时间段（绝对时间或触发前后秒数）、复现步骤或场景、关键日志结论，三项缺一不可。',
    badExample: '只写“有日志”或粘贴一段没有时间、没有复现步骤的日志。',
    placeholder: '时间段 + 复现步骤 + 关键日志片段',
    check: (value: string): string => {
      const hasTime = /(?:\d+\s*(?:秒|分钟|min|s)(?:前|后|内)?|\d{1,2}:\d{2}|\d{4}[-/]\d{1,2}[-/]\d{1,2})/i.test(value);
      const hasScenario = /(复现|步骤|操作|播放|连接|断开|断连|打开|点击|触发|场景)/.test(value);
      const hasLog = /(日志|logcat|事件|超时|timeout|error|异常|hci|fail|失败)/i.test(value);
      if (!hasTime) return '缺少时间段（如 16:30–16:31 或断连前 60 秒）';
      if (!hasScenario) return '缺少复现步骤或场景描述';
      if (!hasLog) return '缺少关键日志片段或日志结论';
      return '';
    },
  },
  hci_snoop: {
    fillWhat: '填写抓包文件名或链接，并写明抓包时间窗口，例如：btsnoop_133_disconnect.log（断连前后 60 秒）。',
    acceptance: '必填：抓包文件/链接标识 + 时间窗口（前后秒数或具体时间段）。',
    badExample: '只写“抓包了”或只有文件名但没有时间范围。',
    placeholder: '抓包文件名/链接 + 时间窗口',
    check: (value: string): string => {
      const hasFile = /(\.log|btsnoop|抓包|snoop|hci|https?:\/\/)/i.test(value);
      const hasWindow = /(?:(?:前后|前|后)?\s*\d+\s*(?:秒|s|分钟|min)|\d{1,2}:\d{2})/i.test(value);
      if (!hasFile) return '缺少抓包文件名、链接或 HCI 抓包标识';
      if (!hasWindow) return '缺少抓包时间窗口（如断连前后 60 秒）';
      return '';
    },
  },
  build_info: {
    fillWhat: '填写固件/版本号与编译号，例如：FW v2.14.3 / build 20261217.1。',
    acceptance: '必填：版本号（vX.Y.Z 或版本字段）+ 编译号/构建号。',
    badExample: '只写“编译过了”或只写“最新版本”。',
    placeholder: '版本号 + 编译号',
    check: (value: string): string => {
      const hasVersion = /(v\d+(?:\.\d+)+|版本[:：]?\s*\S+)/i.test(value);
      const hasBuild = /(build|编译号|编译版本|\d{8})/i.test(value);
      if (!hasVersion) return '缺少固件/版本号（如 v2.14.3）';
      if (!hasBuild) return '缺少编译号或构建号（如 build 20261217.1）';
      return '';
    },
  },
  diff: {
    fillWhat: '填写提交链接、补丁号、commit SHA 或 diff 统计，并补充改动摘要，例如：commit a1b2c3d；HAL 打点 +47/-12。',
    acceptance: '必填：可定位的改动标识（链接 / 补丁号 / commit / diff 统计任一）+ 改动摘要；只写“改了”不算合格。',
    badExample: '只写“已修改代码”或只贴一个无说明的文件名。',
    placeholder: '提交链接/补丁号/commit + 改动摘要',
    check: (value: string): string => {
      const hasRef = /(https?:\/\/|commit|[0-9a-f]{7,40}|(?:MR|PR|!|#)\s*\d+|补丁|patch|\+\d+\s*\/\s*-\d+)/i.test(value);
      if (!hasRef) return '缺少提交链接、补丁号、commit SHA 或 diff 统计';
      if (value.length < 8) return '改动摘要过短，请补充具体改动内容';
      return '';
    },
  },
  cts_result: {
    fillWhat: '填写用例范围/数量与通过失败结论，例如：Bluetooth CTS 相关 42 项全部通过。',
    acceptance: '必填：用例数量或范围 + 通过/失败结论。',
    badExample: '只写“测试通过”但没有数量或范围。',
    placeholder: '用例范围/数量 + 通过/失败结论',
    check: (value: string): string => {
      if (!/\d+/.test(value)) return '缺少用例数量或范围';
      if (!/(通过|失败|pass|fail|成功)/i.test(value)) return '缺少通过或失败结论';
      return '';
    },
  },
  case_result: {
    fillWhat: '填写用例总数与通过/失败数量，例如：回归用例 30 条，通过 28 条，失败 2 条。',
    acceptance: '必填：用例数量 + 通过/失败汇总。',
    badExample: '只写“跑完了”或只写“有失败”。',
    placeholder: '用例总数 + 通过/失败汇总',
    check: (value: string): string => {
      if (!/\d+/.test(value)) return '缺少用例数量';
      if (!/(通过|失败|pass|fail|成功)/i.test(value)) return '缺少通过或失败汇总';
      return '';
    },
  },
  stack_trace: {
    fillWhat: '填写异常类型与定位信息，例如：NullPointerException at BtHal.java:128。',
    acceptance: '必填：异常/错误类型 + 堆栈定位（文件:行号、函数或地址）。',
    badExample: '只写“报错了”或只贴一行无文件行号的描述。',
    placeholder: '异常类型 + 文件:行号/堆栈定位',
    check: (value: string): string => {
      const hasError = /(exception|error|错误|异常|traceback|堆栈)/i.test(value);
      const hasLocation = /(at\s+\S+|\.(?:java|kt|ts|tsx|js|cpp|c|h):\d+|行\s*\d+|#\d+|0x[0-9a-f]+)/i.test(value);
      if (!hasError) return '缺少异常或错误类型';
      if (!hasLocation) return '缺少文件:行号、函数或地址等堆栈定位';
      return '';
    },
  },
  plan_doc: {
    fillWhat: '填写计划文档链接或计划要点，包含阶段/里程碑与排期。',
    acceptance: '必填：文档链接，或包含阶段、交付物与排期的计划内容（至少 8 个字符）。',
    badExample: '只写“有计划了”或只写“待排期”。',
    placeholder: '计划文档链接或阶段/排期要点',
    check: (value: string): string => {
      const hasLink = /https?:\/\//i.test(value);
      const hasPlan = /(计划|阶段|里程碑|排期|步骤|交付)/.test(value);
      if (!hasLink && !hasPlan) return '缺少文档链接或计划阶段/排期内容';
      if (value.length < 8) return '计划内容过短，请补充阶段或排期';
      return '';
    },
  },
  per_order_judgement: {
    fillWhat: '逐条写出判定结论，例如：第 1 单通过；第 2 单驳回：缺少验收记录。',
    acceptance: '必填：至少一条带对象编号的明确判定（通过/驳回/结论）。',
    badExample: '只写“都看过了”或只写“基本没问题”。',
    placeholder: '逐条编号 + 判定结论',
    check: (value: string): string => {
      const hasItem = /(第\s*\d+|#\d+|\d+\s*[.、)]|单号)/.test(value);
      const hasDecision = /(通过|驳回|判定|结论|同意|拒绝)/.test(value);
      if (!hasItem) return '缺少逐条编号或对象标识';
      if (!hasDecision) return '缺少明确判定结论';
      return '';
    },
  },
  citation: {
    fillWhat: '填写规格/协议名称、版本与条款位置，例如：Bluetooth Core Spec 5.4 Vol 4 Part E 7.7.65。',
    acceptance: '必填：来源名称 + 条款/章节位置（Vol/Part/Section/第 X 条等）。',
    badExample: '只写“规格里写了”或只写“标准要求”。',
    placeholder: '规格名称/版本 + 条款或章节位置',
    check: (value: string): string => {
      const hasSource = /(spec|规格|协议|标准|文档|条款|section|vol|part|§|第\s*\d+)/i.test(value);
      const hasClause = /(\d+\.\d+|vol|part|section|条款|章节|第\s*\d+|§)/i.test(value);
      if (!hasSource) return '缺少规格/协议来源名称';
      if (!hasClause) return '缺少条款或章节位置';
      return '';
    },
  },
  match_score: {
    fillWhat: '填写匹配总分与维度得分，例如：匹配分 86；能力 90 / 经验 82 / 稳定性 84。',
    acceptance: '必填：分数数值 + 评分维度说明。',
    badExample: '只写“很匹配”或只写“高分”。',
    placeholder: '匹配总分 + 维度得分',
    check: (value: string): string => {
      if (!/\d/.test(value)) return '缺少匹配分数值';
      if (!/(能力|成功率|余量|维度|匹配|分)/.test(value)) return '缺少评分维度说明';
      return '';
    },
  },
  match_evidence: {
    fillWhat: '填写匹配依据，例如：3 年蓝牙协议栈经验，负责过 A2DP 无声问题定位。',
    acceptance: '必填：至少一条可核验的经历、技能或证据描述（至少 8 个字符）。',
    badExample: '只写“符合要求”或只写“经验丰富”。',
    placeholder: '关键经历/技能/证据描述',
    check: (value: string): string => {
      const hasEvidence = /(证据|经历|技能|项目|匹配|符合|负责|经验|https?:\/\/)/.test(value);
      if (!hasEvidence) return '缺少可核验的经历、技能或证据描述';
      if (value.length < 8) return '匹配证据过短，请补充具体经历';
      return '';
    },
  },
  isp_dump: {
    fillWhat: '填写 ISP dump 文件/链接与抓取参数，例如：isp_dump_20261217.bin（帧号 128，3A 参数已导出）。',
    acceptance: '必填：dump 文件/链接或格式标识 + 抓取参数/帧信息。',
    badExample: '只写“抓了 dump”或只写“数据已导出”。',
    placeholder: 'dump 文件/链接 + 抓取参数或帧信息',
    check: (value: string): string => {
      const hasDump = /(dump|\.bin|\.raw|\.zip|文件|链接|https?:\/\/|isp)/i.test(value);
      if (!hasDump) return '缺少 ISP dump 文件、链接或格式标识';
      if (value.length < 8) return '请补充抓取参数、帧号或导出说明';
      return '';
    },
  },
  doc_no: {
    fillWhat: '填写流程单据号，例如：AP-2026-00128。',
    acceptance: '必填：可定位的单据编号（字母数字组合，至少 4 位）。',
    badExample: '只写“已提交审批”或只写“流程走完了”。',
    placeholder: '流程单据编号，如 AP-2026-00128',
    check: (value: string): string => {
      if (!/(?:[A-Za-z]{1,6}[-_]?\d{2,}|\d{4,})/.test(value)) return '缺少可定位的单据编号';
      return '';
    },
  },
  budget_quota: {
    fillWhat: '填写预算金额与额度说明，例如：预算 12000 元，剩余额度 8000 元。',
    acceptance: '必填：金额数值 + 币种/额度说明。',
    badExample: '只写“预算够”或只写“额度已确认”。',
    placeholder: '预算金额 + 额度说明',
    check: (value: string): string => {
      if (!/\d+(?:\.\d+)?/.test(value)) return '缺少预算金额数值';
      if (!/(预算|额度|金额|元|万|CNY|RMB|¥)/i.test(value)) return '缺少币种或额度说明';
      return '';
    },
  },
  account_receipt: {
    fillWhat: '填写账号/邮箱与开通权限结果，例如：账号 zhangsan@company.com 已开通邮箱、VPN 权限。',
    acceptance: '必填：账号或邮箱标识 + 开通/权限结果。',
    badExample: '只写“账号已开”但没有账号标识或权限说明。',
    placeholder: '账号/邮箱 + 已开通权限',
    check: (value: string): string => {
      const hasAccount = /(@|账号|用户名|邮箱|employee|员工号)/i.test(value);
      const hasResult = /(已开通|开通|权限|邮箱|账号)/.test(value);
      if (!hasAccount) return '缺少账号、邮箱或用户名标识';
      if (!hasResult || value.length < 6) return '缺少开通结果或权限说明';
      return '';
    },
  },
  device_receipt: {
    fillWhat: '填写设备型号/资产编号与签收状态，例如：笔记本 ThinkPad T14，资产编号 NB-0231，已签收。',
    acceptance: '必填：设备/资产编号或型号 + 领用签收状态。',
    badExample: '只写“电脑发了”或只写“设备已领”。',
    placeholder: '设备型号/资产编号 + 签收状态',
    check: (value: string): string => {
      const hasDevice = /(资产|编号|笔记本|设备|电脑|签收|领用|SN|序列号)/i.test(value);
      const hasCode = /([A-Za-z]{1,6}[-_]?\d{2,}|\d{3,})/.test(value);
      if (!hasDevice) return '缺少设备型号或资产编号';
      if (!hasCode) return '缺少可核验的资产编号或序列号';
      return '';
    },
  },
  seat_alloc: {
    fillWhat: '填写工位编号与分配状态，例如：3F-12 工位，已分配。',
    acceptance: '必填：工位/楼层编号 + 分配或登记状态。',
    badExample: '只写“有位置”或只写“已安排”。',
    placeholder: '工位编号 + 分配状态',
    check: (value: string): string => {
      const hasSeat = /(工位|[0-9]+[Ff]|[A-Za-z]-?\d+|\d+\s*号)/.test(value);
      const hasStatus = /(已分配|分配|安排|登记|可用)/.test(value);
      if (!hasSeat) return '缺少工位或楼层编号';
      if (!hasStatus) return '缺少分配或登记状态';
      return '';
    },
  },
  access_card: {
    fillWhat: '填写门禁卡编号与登记状态，例如：门禁卡 AC-0921，已登记并激活。',
    acceptance: '必填：门禁卡编号 + 登记/激活状态。',
    badExample: '只写“门禁卡办了”但没有卡号或登记状态。',
    placeholder: '门禁卡编号 + 登记状态',
    check: (value: string): string => {
      const hasCard = /(门禁卡|卡号|编号)/.test(value);
      const hasNumber = /([A-Za-z]{1,6}[-_]?\d{2,}|\d{3,})/.test(value);
      const hasStatus = /(登记|已办|已发|已激活|已分配|办理)/.test(value);
      if (!hasCard && !hasNumber) return '缺少门禁卡编号';
      if (!hasNumber) return '缺少可核验的门禁卡编号';
      if (!hasStatus) return '缺少登记或激活状态';
      return '';
    },
  },
  noncomp_list: {
    fillWhat: '填写不合规数量与明细摘要，例如：本季度筛出 12 笔不合规差旅报销，涉及 4 个部门。',
    acceptance: '必填：不合规数量或明细清单 + 范围说明。',
    badExample: '只写“有问题”或只写“清单已整理”。',
    placeholder: '不合规数量 + 明细摘要/清单',
    check: (value: string): string => {
      const hasCount = /\d+\s*(笔|条|项|个|人)/.test(value);
      const hasList = /(清单|明细|报销|不合规)/.test(value);
      if (!hasCount) return '缺少不合规数量或明细条数';
      if (!hasList) return '缺少清单范围或不合规说明';
      return '';
    },
  },
  review_opinion: {
    fillWhat: '填写复核结论与处理建议，例如：建议财务按清单复核，超标与重复报销优先处理。',
    acceptance: '必填：明确结论/建议 + 处理动作（至少 8 个字符）。',
    badExample: '只写“看过了”或只写“无意见”。',
    placeholder: '复核结论 + 处理建议',
    check: (value: string): string => {
      const hasOpinion = /(建议|结论|复核|退回|通过|整改|优先|处理)/.test(value);
      if (!hasOpinion) return '缺少明确复核结论或处理建议';
      if (value.length < 8) return '复核意见过短，请补充处理建议';
      return '';
    },
  },
};

export function getCredentialGuide(
  req: Pick<
    CredentialRequirement,
    'key' | 'name' | 'hint' | 'requiredItems' | 'acceptance' | 'badExample'
  >,
): CredentialGuide {
  const rule = CREDENTIAL_RULES[req.key] ?? DEFAULT_GUIDE;
  const requiredItems: string[] = Array.isArray(req.requiredItems)
    ? req.requiredItems.map((item: string) => item.trim()).filter(Boolean)
    : [];
  const hint: string = (req.hint ?? '').trim();
  const fillWhat: string =
    requiredItems.length > 0
      ? `${hint ? `${hint}；` : ''}必填项：${requiredItems.join('、')}`
      : hint || rule.fillWhat;
  return {
    fillWhat,
    acceptance: (req.acceptance ?? '').trim() || rule.acceptance,
    badExample: (req.badExample ?? '').trim() || rule.badExample,
    placeholder: rule.placeholder,
  };
}

export function normalizeCredentialRequirement(
  req: CredentialRequirement,
): CredentialRequirement {
  const requiredItems: string[] = Array.isArray(req.requiredItems)
    ? Array.from(
        new Set(
          req.requiredItems
            .map((item: string) => item.trim())
            .filter((item: string) => item.length > 0),
        ),
      )
    : [];
  const normalized: CredentialRequirement = {
    key: (req.key ?? '').trim(),
    name: (req.name ?? '').trim(),
    hint: (req.hint ?? '').trim(),
    source: req.source ?? 'manual',
  };
  if (requiredItems.length > 0) normalized.requiredItems = requiredItems;
  if ((req.acceptance ?? '').trim()) normalized.acceptance = req.acceptance.trim();
  if ((req.badExample ?? '').trim()) normalized.badExample = req.badExample.trim();
  return normalized;
}

export function credentialRequirementsEqual(
  a: CredentialRequirement,
  b: CredentialRequirement,
): boolean {
  const left = normalizeCredentialRequirement(a);
  const right = normalizeCredentialRequirement(b);
  return JSON.stringify(left) === JSON.stringify(right);
}

export function filterDisabledCredentials(
  requirements: CredentialRequirement[],
  disabledKeys: string[],
): CredentialRequirement[] {
  const disabled = new Set(disabledKeys);
  return requirements.filter((requirement: CredentialRequirement) => !disabled.has(requirement.key));
}

export function mergeCredentialRequirements(
  domainDefaults: CredentialRequirement[],
  issueRequirements: CredentialRequirement[],
): CredentialRequirement[] {
  const merged: CredentialRequirement[] = [];
  const indexByKey = new Map<string, number>();
  for (const item of domainDefaults) {
    const normalized = normalizeCredentialRequirement(item);
    if (!normalized.key || indexByKey.has(normalized.key)) continue;
    indexByKey.set(normalized.key, merged.length);
    merged.push(normalized);
  }
  for (const item of issueRequirements) {
    const normalized = normalizeCredentialRequirement(item);
    if (!normalized.key) continue;
    const existing = indexByKey.get(normalized.key);
    if (existing !== undefined) merged[existing] = normalized;
    else {
      indexByKey.set(normalized.key, merged.length);
      merged.push(normalized);
    }
  }
  return merged;
}

export function validateCredentialValue(
  req: Pick<CredentialRequirement, 'key' | 'name' | 'hint'>,
  value: string,
  link = '',
): CredentialValidation {
  const normalized = value.trim();
  if (!normalized) {
    return { ok: false, reason: '凭证值为必填，不能只填链接或留空' };
  }
  const rule = CREDENTIAL_RULES[req.key] ?? DEFAULT_GUIDE;
  const reason = rule.check(normalized);
  void link;
  if (reason) return { ok: false, reason };
  return { ok: true, reason: '' };
}

export function isCredentialSatisfied(
  req: Pick<CredentialRequirement, 'key' | 'name' | 'hint'>,
  value: string,
  link = '',
): boolean {
  return validateCredentialValue(req, value, link).ok;
}

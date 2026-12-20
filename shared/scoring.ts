export type AdmissionDimensionKey = 'assertions' | 'runs' | 'nodes';

export interface AdmissionDimension {
  key: AdmissionDimensionKey;
  label: string;
  raw: number;
  cap: number;
  weight: number;
  points: number;
}

export interface AdmissionBreakdown {
  dimensions: AdmissionDimension[];
  total: number | null;
}

export interface HardGateCheck {
  key: 'repo' | 'implementation' | 'entry';
  label: string;
  passed: boolean;
  reason: string;
}

export interface HardGateEvaluation {
  passed: boolean;
  reason: string | null;
  checks: HardGateCheck[];
}

const ADMISSION_BASE = 50;
const ADMISSION_DIMENSIONS: Array<{
  key: AdmissionDimensionKey;
  label: string;
  cap: number;
  weight: number;
}> = [
  { key: 'assertions', label: '断言数', cap: 40, weight: 0.6 },
  { key: 'runs', label: '跑批数', cap: 30, weight: 0.5 },
  { key: 'nodes', label: '节点数', cap: 10, weight: 1.2 },
];

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function computeAdmissionBreakdown(
  assertions: number | null | undefined,
  runs: number | null | undefined,
  nodes: number | null | undefined,
): AdmissionBreakdown {
  const values: Record<AdmissionDimensionKey, number | null | undefined> = {
    assertions,
    runs,
    nodes,
  };
  const dimensions: AdmissionDimension[] = ADMISSION_DIMENSIONS.map((dim) => {
    const rawValue = values[dim.key];
    const raw = typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;
    const capped = Math.min(dim.cap, raw);
    return {
      key: dim.key,
      label: dim.label,
      raw,
      cap: dim.cap,
      weight: dim.weight,
      points: round1(capped * dim.weight),
    };
  });
  const hasAny = dimensions.some((d) => d.raw > 0);
  if (!hasAny) return { dimensions, total: null };
  const total = round1(
    Math.min(100, ADMISSION_BASE + dimensions.reduce((sum, d) => sum + d.points, 0)),
  );
  return { dimensions, total };
}

const REPO_BLOCK_HINT = /不可达|内网|私有|授权|公开/;
const IMPL_BLOCK_HINT = /旧版|无.{0,6}实现/;
const ENTRY_BLOCK_HINT = /无入口|缺少入口/;

export interface HardGateInput {
  repoUrl: string;
  entryCmd: string;
  assertions: number | null;
  runs: number | null;
  nodes: number | null;
  storedReason?: string | null;
}

export function evaluateHardGate(input: HardGateInput): HardGateEvaluation {
  const stored = (input.storedReason ?? '').trim();
  const repoUrl = (input.repoUrl ?? '').trim();
  const entryCmd = (input.entryCmd ?? '').trim();
  const evidence =
    (input.assertions ?? 0) > 0 || (input.runs ?? 0) > 0 || (input.nodes ?? 0) > 0;

  let repoCheck: HardGateCheck;
  if (!repoUrl) {
    repoCheck = { key: 'repo', label: '代码可公开打开', passed: false, reason: '缺少仓库地址' };
  } else if (stored && REPO_BLOCK_HINT.test(stored) && !stored.includes('无入口')) {
    repoCheck = { key: 'repo', label: '代码可公开打开', passed: false, reason: stored };
  } else if (stored && /不可达|私有|内网|未授权/.test(stored)) {
    repoCheck = { key: 'repo', label: '代码可公开打开', passed: false, reason: stored };
  } else {
    repoCheck = { key: 'repo', label: '代码可公开打开', passed: true, reason: '仓库地址已登记' };
  }

  let implCheck: HardGateCheck;
  if (stored && IMPL_BLOCK_HINT.test(stored)) {
    implCheck = { key: 'implementation', label: '包含真实现', passed: false, reason: stored };
  } else if (!evidence) {
    implCheck = {
      key: 'implementation',
      label: '包含真实现',
      passed: false,
      reason: '未提供断言、跑批或节点证据',
    };
  } else {
    implCheck = {
      key: 'implementation',
      label: '包含真实现',
      passed: true,
      reason: `断言 ${input.assertions ?? 0} · 跑批 ${input.runs ?? 0} · 节点 ${input.nodes ?? 0}`,
    };
  }

  let entryCheck: HardGateCheck;
  if (stored && ENTRY_BLOCK_HINT.test(stored)) {
    entryCheck = { key: 'entry', label: '有可运行入口', passed: false, reason: stored };
  } else if (!entryCmd) {
    entryCheck = { key: 'entry', label: '有可运行入口', passed: false, reason: '缺少可运行入口命令' };
  } else {
    entryCheck = { key: 'entry', label: '有可运行入口', passed: true, reason: `入口命令 ${entryCmd}` };
  }

  const checks = [repoCheck, implCheck, entryCheck];
  const failed = checks.filter((c) => !c.passed);
  const passed = failed.length === 0;
  const reason = passed
    ? null
    : stored && failed.some((c) => c.reason === stored)
      ? stored
      : failed.map((c) => c.reason).join('；');
  return { passed, reason, checks };
}

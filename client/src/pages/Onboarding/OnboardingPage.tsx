import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Upload, XCircle } from 'lucide-react';
import {
  ONBOARDING_MISSING_CATEGORIES,
  ONBOARDING_MISSING_CATEGORY_META,
  isOnboardingMissingCategory,
  type OnboardingCandidateInfo,
  type OnboardingCheck,
  type OnboardingImportRequest,
  type OnboardingMissingCategory,
  type OnboardingReviewRequest,
  type OnboardingReviewStatus,
  type OnboardingVerdict,
} from '@shared/api.interface';
import {
  getErrorMessage,
  getMe,
  importOnboarding,
  listOnboarding,
  reviewOnboarding,
} from '@/api/console';
import {
  DomainChip,
  EmptyState,
  ErrorBlock,
  PageHeader,
  SectionSkeleton,
  fmtDateTime,
} from '@/components/console/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { PaginationBar } from '@client/src/components/console/PaginationBar';
import { useRolePreview } from '@client/src/components/console/role-preview';

const PENDING_PAGE_SIZE = 10;

const EXAMPLE_RAW =
  '巡检助手 | patrol | https://github.com/acme/patrol-agent | python main.py | 120 | 30 | 8 | 张三';

const PENDING_INTEGRATION_REGEX = /feishu|飞书|gitlab|资产|asset|\bci\b/i;

const POOL_ORDER: OnboardingVerdict[] = ['可直接接入', '只能登记', '待补权限'];

const POOL_HINTS: Record<OnboardingVerdict, string> = {
  可直接接入: '三验全部通过，可由管理员复核后直接上架',
  只能登记: '仓库可公开访问但缺少真实现或运行入口，先登记档案待补全',
  待补权限: '涉及内网仓库或受限权限，需补齐访问能力后再复核',
};

const VERDICT_STYLE: Record<OnboardingVerdict, string> = {
  可直接接入: 'border-status-success/40 bg-status-success/10 text-status-success',
  只能登记: 'border-status-warning/40 bg-status-warning/10 text-status-warning',
  待补权限: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
};

const VERDICT_TAGS: Record<OnboardingVerdict, string> = {
  可直接接入: '上架可派活',
  只能登记: '未验证',
  待补权限: '待接入',
};

const VerdictTag: React.FC<{ verdict: OnboardingVerdict }> = ({ verdict }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${VERDICT_STYLE[verdict]}`}
  >
    {VERDICT_TAGS[verdict]}
  </span>
);

const REVIEW_STATUS_LABELS: Record<OnboardingReviewStatus, string> = {
  pending: '待复核',
  approved: '已通过',
  rejected: '已驳回',
};

const REVIEW_STATUS_STYLE: Record<OnboardingReviewStatus, string> = {
  pending: 'border-status-warning/40 bg-status-warning/10 text-status-warning',
  approved: 'border-status-success/40 bg-status-success/10 text-status-success',
  rejected: 'border-status-danger/40 bg-status-danger/10 text-status-danger',
};

interface ReviewVariables {
  id: string;
  action: 'approve' | 'reject';
  note?: string;
}

interface ReviewTarget {
  record: OnboardingCandidateInfo;
  action: 'approve' | 'reject';
}

const VerdictBadge: React.FC<{ verdict: OnboardingVerdict }> = ({ verdict }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${VERDICT_STYLE[verdict]}`}
  >
    {verdict}
  </span>
);

const ReviewStatusTag: React.FC<{ status: OnboardingReviewStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${REVIEW_STATUS_STYLE[status]}`}
  >
    {REVIEW_STATUS_LABELS[status]}
  </span>
);

const MetaItem: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className="min-w-0">
    <span className="text-[11px] text-muted-foreground">{label}：</span>
    <span className="break-words text-[12px] text-foreground">{children}</span>
  </div>
);

function renderRepo(repo: string): React.ReactNode {
  if (!repo) return '—';
  if (/^https?:\/\//i.test(repo)) {
    return (
      <UniversalLink
        to={repo}
        target="_blank"
        rel="noreferrer"
        className="break-all text-status-info underline"
      >
        {repo}
      </UniversalLink>
    );
  }
  return <span className="break-all">{repo}</span>;
}

const RecordCard: React.FC<{
  record: OnboardingCandidateInfo;
  threshold: number;
  canManageAgents: boolean;
  onReview: (record: OnboardingCandidateInfo, action: 'approve' | 'reject') => void;
}> = ({ record, threshold, canManageAgents, onReview }) => {
  const hasScore: boolean = record.admissionScore !== null;
  const scorePassed: boolean = hasScore && record.admissionScore !== null
    ? record.admissionScore >= threshold
    : false;
  const scoreLabel: string = !hasScore ? '暂无分数' : scorePassed ? '达到阈值' : '低于阈值';
  const scoreStyle: string = !hasScore
    ? 'border-border bg-muted text-muted-foreground'
    : scorePassed
      ? 'border-status-success/40 bg-status-success/10 text-status-success'
      : 'border-status-danger/40 bg-status-danger/10 text-status-danger';

  return (
    <li className="rounded-md border border-border bg-card p-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-semibold text-foreground">{record.name}</span>
        <VerdictBadge verdict={record.verdict} />
        <VerdictTag verdict={record.verdict} />
        <ReviewStatusTag status={record.reviewStatus} />
        <span className="tnum ml-auto text-[11px] text-muted-foreground">
          {fmtDateTime(record.createdAt)}
        </span>
      </div>

      <div className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
        <MetaItem label="域">
          <DomainChip name={record.domain} />
        </MetaItem>
        <MetaItem label="仓库">{renderRepo(record.repo)}</MetaItem>
        <MetaItem label="入口命令">
          <span className="tnum break-all">{record.entry || '—'}</span>
        </MetaItem>
        <MetaItem label="维护人">{record.maintainer || '—'}</MetaItem>
        <MetaItem label="作者">{record.author || '—'}</MetaItem>
        <MetaItem label="来源">{record.source || '—'}</MetaItem>
        <MetaItem label="来源链接">
          {record.sourceUrl ? (
            <UniversalLink
              to={record.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="break-all text-status-info underline"
            >
              {record.sourceUrl}
            </UniversalLink>
          ) : (
            '—'
          )}
        </MetaItem>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
        <span>
          断言 <span className="tnum text-foreground">{record.assertions ?? '—'}</span>
        </span>
        <span>
          跑批 <span className="tnum text-foreground">{record.runs ?? '—'}</span>
        </span>
        <span>
          节点 <span className="tnum text-foreground">{record.nodes ?? '—'}</span>
        </span>
        <span>
          接入分 / 阈值{' '}
          <span className="tnum text-foreground">
            {hasScore ? record.admissionScore : '—'} / {threshold}
          </span>
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap ${scoreStyle}`}
        >
          {scoreLabel}
        </span>
      </div>

      <div className="mt-3 space-y-1">
        <p className="text-[12px] font-medium text-foreground">三验结论</p>
        <ul className="space-y-1">
          {record.checks.map((check: OnboardingCheck) => (
            <li key={check.key} className="flex items-start gap-2">
              {check.passed ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-status-success"
                  aria-hidden
                />
              ) : (
                <XCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-status-danger"
                  aria-hidden
                />
              )}
              <div className="min-w-0 text-[12px]">
                <span className="font-medium text-foreground">{check.label}</span>
                <span
                  className={
                    check.passed
                      ? 'ml-1.5 text-status-success'
                      : 'ml-1.5 text-status-danger'
                  }
                >
                  {check.passed ? '通过' : '未通过'}
                </span>
                <p className="break-words text-muted-foreground">{check.reason}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 space-y-1">
        <p className="text-[12px] font-medium text-foreground">缺口（missing）</p>
        {record.missing.length === 0 ? (
          <p className="text-[12px] text-status-success">无缺口</p>
        ) : (
          <ul className="space-y-1">
            {record.missing.map((item: string, index: number) => (
              <li
                key={`${record.id}-missing-${index}`}
                className="flex flex-wrap items-start gap-1.5 text-[12px] text-foreground"
              >
                <span className="break-words">{item}</span>
                {PENDING_INTEGRATION_REGEX.test(item) ? (
                  <span className="inline-flex items-center rounded-full border border-status-warning/40 bg-status-warning/10 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-status-warning">
                    待接入
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2">
        <span className="text-[12px] text-muted-foreground">人工复核</span>
        {record.reviewStatus === 'pending' ? (
          canManageAgents ? (
            <>
              <Button size="sm" onClick={() => onReview(record, 'approve')}>
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                {record.verdict === '可直接接入'
                  ? '通过上架'
                  : record.verdict === '只能登记'
                    ? '登记入档'
                    : '复核通过'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onReview(record, 'reject')}
              >
                <XCircle className="h-4 w-4" aria-hidden />
                驳回
              </Button>
            </>
          ) : (
            <span className="text-[12px] text-muted-foreground">待管理员复核</span>
          )
        ) : (
          <>
            <span className="text-[12px] text-muted-foreground">
              复核人：{record.reviewedBy || '—'}
            </span>
            <span className="tnum text-[12px] text-muted-foreground">
              复核时间：{fmtDateTime(record.reviewedAt)}
            </span>
            {record.note ? (
              <span className="break-words text-[12px] text-muted-foreground">
                备注：{record.note}
              </span>
            ) : null}
            {record.agentId ? (
              <Link
                to={`/team/agent/${record.agentId}`}
                className="text-[12px] font-medium text-primary underline"
              >
                查看智能体
              </Link>
            ) : record.reviewStatus === 'approved' ? (
              <span className="text-[12px] text-muted-foreground">未生成智能体</span>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
};

const OnboardingPage: React.FC = () => {
  const { effectivePermissions } = useRolePreview();
  const queryClient = useQueryClient();

  const [searchParams] = useSearchParams();
  const pendingPoolRef = useRef<HTMLElement | null>(null);
  const initialCategoryParam: string = searchParams.get('missingCategory') ?? '';
  const [missingFilter, setMissingFilter] = useState<'all' | OnboardingMissingCategory>(
    isOnboardingMissingCategory(initialCategoryParam) ? initialCategoryParam : 'all',
  );
  const [categoryPages, setCategoryPages] = useState<Record<OnboardingMissingCategory, number>>({
    A: 1,
    B: 1,
    C: 1,
  });

  const [raw, setRaw] = useState('');
  const [author, setAuthor] = useState('');
  const [source, setSource] = useState('');
  const [formError, setFormError] = useState('');

  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState('');

  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  const onboardingQuery = useQuery({ queryKey: ['onboarding'], queryFn: listOnboarding });

  useEffect(() => {
    if (!isOnboardingMissingCategory(initialCategoryParam) || !onboardingQuery.data) return;
    const timer: number = window.setTimeout(() => {
      pendingPoolRef.current?.scrollIntoView({ block: 'start' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [initialCategoryParam, onboardingQuery.data]);

  const importMutation = useMutation({
    mutationFn: (body: OnboardingImportRequest) => importOnboarding(body),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['onboarding'] });
      setRaw('');
      setFormError('');
      toast.success('候选记录已导入');
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '导入失败');
      setFormError(message);
      toast.error(message);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (vars: ReviewVariables) => {
      const body: OnboardingReviewRequest = { action: vars.action };
      if (vars.note) body.note = vars.note;
      return reviewOnboarding(vars.id, body);
    },
    retry: false,
    onSuccess: () => {
      const approved: boolean = reviewTarget?.action === 'approve';
      void queryClient.invalidateQueries({ queryKey: ['onboarding'] });
      setReviewTarget(null);
      setReviewNote('');
      setReviewError('');
      toast.success(approved ? '复核通过' : '已驳回');
    },
    onError: (err: Error) => {
      const message: string = getErrorMessage(err, '复核失败');
      setReviewError(message);
      toast.error(message);
    },
  });

  const canManageAgents: boolean =
    (effectivePermissions ?? meQuery.data?.permissions)?.canManageAgents === true;
  const records: OnboardingCandidateInfo[] = onboardingQuery.data?.records ?? [];
  const threshold: number = onboardingQuery.data?.threshold ?? 0;
  const pools = useMemo(
    () =>
      POOL_ORDER.map((verdict: OnboardingVerdict) => ({
        verdict,
        records: records.filter(
          (record: OnboardingCandidateInfo) => record.verdict === verdict,
        ),
      })),
    [records],
  );

  const pendingGroups = useMemo(() => {
    const pending: OnboardingCandidateInfo[] = records.filter(
      (record: OnboardingCandidateInfo) => record.verdict === '待补权限',
    );
    return ONBOARDING_MISSING_CATEGORIES.map((category: OnboardingMissingCategory) => ({
      category,
      meta: ONBOARDING_MISSING_CATEGORY_META[category],
      records: pending.filter(
        (record: OnboardingCandidateInfo) => record.missingCategory === category,
      ),
    }));
  }, [records]);

  const pendingTotal: number = useMemo(
    () => pendingGroups.reduce((sum, group) => sum + group.records.length, 0),
    [pendingGroups],
  );

  const visiblePendingGroups = useMemo(
    () =>
      pendingGroups
        .filter((group) => missingFilter === 'all' || group.category === missingFilter)
        .map((group) => {
          const totalPages: number = Math.max(
            1,
            Math.ceil(group.records.length / PENDING_PAGE_SIZE),
          );
          const page: number = Math.min(categoryPages[group.category], totalPages);
          const start: number = (page - 1) * PENDING_PAGE_SIZE;
          return {
            ...group,
            page,
            totalPages,
            visibleRecords: group.records.slice(start, start + PENDING_PAGE_SIZE),
          };
        }),
    [pendingGroups, missingFilter, categoryPages],
  );

  const selectMissingFilter = (value: 'all' | OnboardingMissingCategory): void => {
    setMissingFilter(value);
    setCategoryPages({ A: 1, B: 1, C: 1 });
  };

  const setCategoryPage = (category: OnboardingMissingCategory, page: number): void => {
    setCategoryPages((prev: Record<OnboardingMissingCategory, number>) => ({
      ...prev,
      [category]: page,
    }));
  };

  const fillExample = (): void => {
    setRaw(EXAMPLE_RAW);
    setFormError('');
  };

  const handleImport = (): void => {
    setFormError('');
    if (raw.trim() === '') {
      setFormError('请粘贴候选清单或 JSON 记录后再导入');
      return;
    }
    const body: OnboardingImportRequest = { raw };
    if (author.trim() !== '') body.author = author.trim();
    if (source.trim() !== '') body.source = source.trim();
    importMutation.mutate(body);
  };

  const openReview = (
    record: OnboardingCandidateInfo,
    action: 'approve' | 'reject',
  ): void => {
    setReviewTarget({ record, action });
    setReviewNote('');
    setReviewError('');
  };

  const closeReview = (): void => {
    if (reviewMutation.isPending) return;
    setReviewTarget(null);
    setReviewNote('');
    setReviewError('');
  };

  const handleReviewSubmit = (): void => {
    if (!reviewTarget) return;
    const vars: ReviewVariables = {
      id: reviewTarget.record.id,
      action: reviewTarget.action,
    };
    const noteText: string = reviewNote.trim();
    if (noteText !== '') vars.note = noteText;
    reviewMutation.mutate(vars);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="批量接入"
        subtitle="粘贴候选清单，逐条校验并人工复核上架"
      />

      <section className="space-y-3 rounded-md border border-border bg-card p-4 shadow-xs">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-foreground">粘贴候选清单</h2>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            每行一条：以 <span className="tnum">|</span>、逗号或 Tab 分隔，字段按顺序为
            <span className="tnum mx-1 text-foreground">
              名称 | 域key | 仓库地址 | 入口命令 | assertions | runs | nodes | 维护人
            </span>
            ；一行只有以 http(s):// 开头的仓库地址时，只登记仓库；也支持 JSON 数组、{' '}
            <span className="tnum">{'{ items: [...] }'}</span> 或单个对象，字段名用 name、domain、repo、entry、
            assertions、runs、nodes、maintainer，可附带 verdict（可直接接入 / 只能登记 /
            待补权限）与 missing 数组。单次最多 100 条。
          </p>
        </div>

        <div className="rounded-md border border-dashed border-border bg-background/60 px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">可复制示例</p>
            <Button variant="outline" size="sm" onClick={fillExample}>
              填入示例
            </Button>
          </div>
          <code className="tnum mt-1 block break-all text-[12px] text-foreground">
            {EXAMPLE_RAW}
          </code>
        </div>

        <div className="space-y-1">
          <Label htmlFor="onboarding-raw">候选清单</Label>
          <Textarea
            id="onboarding-raw"
            rows={6}
            value={raw}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRaw(e.target.value)}
            placeholder={EXAMPLE_RAW}
            className="tnum text-[12px]"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="onboarding-author">作者（可选）</Label>
            <Input
              id="onboarding-author"
              value={author}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAuthor(e.target.value)}
              placeholder="如：张三"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="onboarding-source">来源（可选）</Label>
            <Input
              id="onboarding-source"
              value={source}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSource(e.target.value)}
              placeholder="如：周会收集 / 外部提交"
            />
          </div>
        </div>

        {formError ? <ErrorBlock message={formError} /> : null}

        <div className="flex justify-end">
          <Button onClick={handleImport} disabled={importMutation.isPending}>
            <Upload className="h-4 w-4" aria-hidden />
            {importMutation.isPending ? '导入中…' : '导入候选'}
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-foreground">候选记录</h2>
          <span className="text-[12px] text-muted-foreground">
            共 <span className="tnum text-foreground">{records.length}</span> 条 · 准入阈值{' '}
            <span className="tnum text-foreground">{threshold}</span> 分
          </span>
        </div>

        {onboardingQuery.isLoading ? (
          <SectionSkeleton rows={4} />
        ) : onboardingQuery.error ? (
          <ErrorBlock
            message={getErrorMessage(onboardingQuery.error, '加载候选记录失败')}
            onRetry={() => {
              void onboardingQuery.refetch();
            }}
          />
        ) : records.length === 0 ? (
          <EmptyState
            title="还没有候选记录"
            description="粘贴候选清单或 JSON 后点击「导入候选」，系统会逐条给出三验结论与缺口。"
            action={
              <Button variant="outline" size="sm" onClick={fillExample}>
                填入示例
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3" aria-label="三档分池计数">
              {pools.map(
                (pool: { verdict: OnboardingVerdict; records: OnboardingCandidateInfo[] }) => (
                  <div
                    key={pool.verdict}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <VerdictBadge verdict={pool.verdict} />
                      <VerdictTag verdict={pool.verdict} />
                    </div>
                    <span className="tnum text-[18px] font-bold text-foreground">
                      {pool.records.length}
                      <span className="ml-1 text-[11px] font-normal text-muted-foreground">条</span>
                    </span>
                  </div>
                ),
              )}
            </div>
            {pools.map(
              (pool: { verdict: OnboardingVerdict; records: OnboardingCandidateInfo[] }) => (
                <section
                  key={pool.verdict}
                  ref={pool.verdict === '待补权限' ? pendingPoolRef : undefined}
                  aria-label={`${pool.verdict}池`}
                  className="relative rounded-md border border-border bg-secondary/30 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerdictBadge verdict={pool.verdict} />
                      <VerdictTag verdict={pool.verdict} />
                      <h3 className="font-display text-[14px] font-bold text-foreground">
                        {pool.verdict}池
                      </h3>
                      <span className="tnum rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground">
                        {pool.records.length} 条
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {POOL_HINTS[pool.verdict]}
                    </span>
                  </div>
                  {pool.verdict === '待补权限' ? (
                    <div className="space-y-3">
                      <div
                        className="flex flex-wrap items-center gap-2"
                        role="group"
                        aria-label="待补权限分组筛选"
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant={missingFilter === 'all' ? 'default' : 'outline'}
                          onClick={() => selectMissingFilter('all')}
                        >
                          全部 <span className="tnum">{pendingTotal}</span>
                        </Button>
                        {pendingGroups.map((group) => (
                          <Button
                            key={group.category}
                            type="button"
                            size="sm"
                            variant={missingFilter === group.category ? 'default' : 'outline'}
                            onClick={() => selectMissingFilter(group.category)}
                          >
                            {group.category} 类 <span className="tnum">{group.records.length}</span>
                          </Button>
                        ))}
                      </div>

                      <div className="grid gap-2 lg:grid-cols-3">
                        {pendingGroups.map((group) => (
                          <div
                            key={group.category}
                            className="rounded-md border border-border bg-card p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-foreground">
                                {group.category} 类
                              </span>
                              <span className="tnum text-[12px] font-medium text-foreground">
                                {group.records.length} 条
                              </span>
                            </div>
                            <p className="mt-1 break-words text-[11px] leading-relaxed text-muted-foreground">
                              {group.meta.label}
                            </p>
                            <p className="mt-1 break-words text-[11px] leading-relaxed text-foreground">
                              补齐动作：{group.meta.action}
                            </p>
                          </div>
                        ))}
                      </div>

                      {visiblePendingGroups.map((group) => (
                        <div
                          key={group.category}
                          className="space-y-2 rounded-md border border-border bg-card p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-[12px] font-semibold text-foreground">
                                {group.category} 类 · {group.meta.label}
                              </p>
                              <p className="mt-1 break-words text-[11px] leading-relaxed text-muted-foreground">
                                补齐动作：{group.meta.action}
                              </p>
                            </div>
                            <span className="tnum rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-foreground">
                              {group.records.length} 条
                            </span>
                          </div>
                          {group.records.length === 0 ? (
                            <p className="rounded-md border border-dashed border-border bg-background/60 px-3 py-2 text-[12px] text-muted-foreground">
                              本组暂无记录
                            </p>
                          ) : (
                            <>
                              <ul className="space-y-3">
                                {group.visibleRecords.map((record: OnboardingCandidateInfo) => (
                                  <RecordCard
                                    key={record.id}
                                    record={record}
                                    threshold={threshold}
                                    canManageAgents={canManageAgents}
                                    onReview={openReview}
                                  />
                                ))}
                              </ul>
                              {group.records.length > PENDING_PAGE_SIZE ? (
                                <PaginationBar
                                  page={group.page}
                                  pageSize={PENDING_PAGE_SIZE}
                                  total={group.records.length}
                                  onPageChange={(page: number) =>
                                    setCategoryPage(group.category, page)
                                  }
                                  itemLabel="条记录"
                                />
                              ) : null}
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : pool.records.length === 0 ? (
                    <p className="rounded-md border border-dashed border-border bg-card px-3 py-2 text-[12px] text-muted-foreground">
                      本池暂无记录
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {pool.records.map((record: OnboardingCandidateInfo) => (
                        <RecordCard
                          key={record.id}
                          record={record}
                          threshold={threshold}
                          canManageAgents={canManageAgents}
                          onReview={openReview}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              ),
            )}
          </div>
        )}
      </section>

      <Dialog
        open={reviewTarget !== null}
        onOpenChange={(open: boolean) => {
          if (!open) closeReview();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {reviewTarget?.action === 'approve'
                ? reviewTarget.record.verdict === '可直接接入'
                  ? '通过上架'
                  : reviewTarget.record.verdict === '只能登记'
                    ? '登记入档（未验证）'
                    : '复核通过'
                : '驳回接入'}
            </DialogTitle>
            <DialogDescription>
              {reviewTarget
                  ? `候选「${reviewTarget.record.name}」：${
                      reviewTarget.action === 'approve'
                        ? reviewTarget.record.verdict === '可直接接入'
                          ? '通过后生成智能体并按准入分决定是否上架（进入派活池）。'
                          : reviewTarget.record.verdict === '只能登记'
                            ? '通过后登记到智能体档案并标「未验证」，不进入派活池。'
                            : '该记录待补权限，通过后保留为待接入，不生成智能体。'
                        : '驳回后该记录标记为已驳回，不会生成智能体。'
                  }`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <Label htmlFor="review-note">备注（可选）</Label>
            <Textarea
              id="review-note"
              rows={3}
              value={reviewNote}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setReviewNote(e.target.value)
              }
              placeholder="填写复核说明"
            />
          </div>

          {reviewError ? <ErrorBlock message={reviewError} /> : null}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={closeReview}
              disabled={reviewMutation.isPending}
            >
              取消
            </Button>
            <Button
              variant={reviewTarget?.action === 'reject' ? 'destructive' : 'default'}
              onClick={handleReviewSubmit}
              disabled={reviewMutation.isPending}
            >
              {reviewMutation.isPending
                ? '提交中…'
                : reviewTarget?.action === 'approve'
                  ? '确认通过'
                  : '确认驳回'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OnboardingPage;

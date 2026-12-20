import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, FlaskConical, Info } from 'lucide-react';
import type { DomainInfo, ParseResponse, ParseStage } from '@shared/api.interface';
import { getErrorMessage, parseRequest } from '@client/src/api/console';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { ErrorBlock } from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';

interface ExplainExample {
  text: string;
  reason: string;
}

const CORRECT_EXAMPLES: ExplainExample[] = [
  {
    text: '先审合同条款，再改 HAL 打点，最后跑回归验证',
    reason: '三个分句分别命中合同/条款、HAL/打点、回归/验证，按顺序拆成 3 环并串前置依赖。',
  },
  {
    text: '查蓝牙规格，然后定位蓝牙断连，最后跑回归测试',
    reason: '命中规格、断连、回归三类关键词，按连接词顺序拆成 3 环。',
  },
  {
    text: '查蓝牙规格，再开账号邮箱，最后登记工位门禁卡',
    reason: '规格检索、IT 支持、行政后勤三个域都能命中关键词，拆成 3 环。',
  },
];

const WRONG_EXAMPLES: ExplainExample[] = [
  {
    text: '整理会议纪要并同步给项目组',
    reason: '两个动作都没有命中任何域关键词，会被合并成 1 个 unclassified 兜底环。',
  },
  {
    text: '修复 HAL 驱动和蓝牙断连问题',
    reason: '含“和”并列但规则只按关键词边界切分，会拆成 HAL 与蓝牙两环，实际可能是同一件排查工作，需要人工合并。',
  },
  {
    text: '先和产品确认需求，再和设计评审交互，接着开发联调，最后上线复盘',
    reason: '超长复合句没有任何域关键词，多个分句会被合并成一个兜底环，无法按动作拆开。',
  },
  {
    text: '新同事报到，安排座位和门卡',
    reason: '“报到/座位/门卡”是跨域同义说法，没有命中“入职/工位/门禁卡”等关键词，会落兜底域。',
  },
];

const RULE_TEXT =
  '按各域关键词命中 + 标点/连接词（，。；然后/再/最后/之后）切分，每段映射到命中关键词的域，按出现顺序串前置依赖；无关键词命中落 unclassified 兜底。';

export const ChainExplainPanel: React.FC<{
  domains: DomainInfo[];
  defaultOpen?: boolean;
}> = ({ domains, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [trialText, setTrialText] = useState('');
  const [trialError, setTrialError] = useState('');
  const [trialResult, setTrialResult] = useState<ParseResponse | null>(null);

  const domainMap = new Map(domains.map((domain: DomainInfo) => [domain.key, domain]));
  const trialMutation = useMutation({
    mutationFn: (value: string) => parseRequest(value),
    retry: false,
    onSuccess: (response: ParseResponse) => {
      setTrialResult(response);
      setTrialError('');
    },
    onError: (error: unknown) => {
      setTrialResult(null);
      setTrialError(getErrorMessage(error, '试拆失败，请调整描述后重试'));
    },
  });

  const runTrial = (value: string): void => {
    const content = value.trim();
    if (!content) {
      setTrialError('请输入要试拆的一句话诉求');
      return;
    }
    setTrialText(content);
    setTrialError('');
    trialMutation.mutate(content);
  };

  const hasUnclassified: boolean =
    trialResult?.stages.some((stage: ParseStage) => stage.domainKey === 'unclassified') ?? false;

  return (
    <div className="rounded-md border border-border bg-card">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] font-medium text-foreground"
        onClick={() => setOpen((prev: boolean) => !prev)}
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5">
          <FlaskConical className="h-3.5 w-3.5 text-primary" />
          拆链能力说明 / 试拆
        </span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        )}
      </button>

      {open ? (
        <div className="space-y-3 border-t border-border p-3">
          <div className="flex items-start gap-2 rounded-md border border-border bg-background/60 p-2.5 text-[12px] text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-info" />
            <div className="space-y-1">
              <p className="break-words">{RULE_TEXT}</p>
              <p className="font-medium text-status-warning">规则版拆解，未接模型</p>
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            <div className="space-y-2 rounded-md border border-status-success/40 bg-status-success/5 p-2.5">
              <p className="text-[12px] font-medium text-status-success">能正确拆</p>
              <ul className="space-y-2">
                {CORRECT_EXAMPLES.map((example: ExplainExample) => (
                  <li
                    key={example.text}
                    className="space-y-1 rounded border border-border bg-card p-2"
                  >
                    <p className="break-words text-[12px] font-medium text-foreground">
                      {example.text}
                    </p>
                    <p className="break-words text-[11px] text-muted-foreground">
                      原因：{example.reason}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={trialMutation.isPending}
                      onClick={() => runTrial(example.text)}
                    >
                      试拆
                    </Button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 rounded-md border border-status-danger/40 bg-status-danger/5 p-2.5">
              <p className="text-[12px] font-medium text-status-danger">会拆错</p>
              <ul className="space-y-2">
                {WRONG_EXAMPLES.map((example: ExplainExample) => (
                  <li
                    key={example.text}
                    className="space-y-1 rounded border border-border bg-card p-2"
                  >
                    <p className="break-words text-[12px] font-medium text-foreground">
                      {example.text}
                    </p>
                    <p className="break-words text-[11px] text-muted-foreground">
                      原因：{example.reason}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={trialMutation.isPending}
                      onClick={() => runTrial(example.text)}
                    >
                      试拆
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border bg-background/50 p-2.5">
            <p className="text-[12px] font-medium text-foreground">现场试拆</p>
            <div className="flex flex-wrap gap-2">
              <Input
                value={trialText}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  setTrialText(event.target.value)
                }
                placeholder="输入一句话诉求，查看拆成几环、每环域和命中关键词"
                aria-label="试拆输入"
                className="h-8 min-w-[220px] flex-1 text-[12px]"
              />
              <Button
                size="sm"
                className="h-8 text-[12px]"
                disabled={trialMutation.isPending || !trialText.trim()}
                onClick={() => runTrial(trialText)}
              >
                {trialMutation.isPending ? '试拆中...' : '试拆'}
              </Button>
            </div>
            {trialError ? <ErrorBlock message={trialError} /> : null}
            {trialResult ? (
              <div className="space-y-2">
                <p className="tnum text-[12px] font-medium text-foreground">
                  拆成 {trialResult.stages.length} 环
                </p>
                {hasUnclassified ? (
                  <p className="rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-2 text-[12px] text-status-warning">
                    未命中任何域关键词，已落兜底域，请手动指定域
                  </p>
                ) : null}
                <ol className="space-y-1.5">
                  {trialResult.stages.map((stage: ParseStage, index: number) => {
                    const domain = domainMap.get(stage.domainKey);
                    const keywords: string[] = stage.matchedKeywords ?? [];
                    return (
                      <li
                        key={`${stage.domainKey}-${index}`}
                        className="rounded-md border border-border bg-card p-2 text-[12px]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="tnum font-medium text-foreground">第 {index + 1} 环</span>
                          <span className="text-muted-foreground">域：</span>
                          <span
                            className={cn(
                              'rounded-full border px-1.5 py-0.5 text-[11px] font-medium',
                              stage.domainKey === 'unclassified'
                                ? 'border-status-warning/50 bg-status-warning/10 text-status-warning'
                                : 'border-border bg-secondary text-secondary-foreground',
                            )}
                          >
                            {domain?.name ?? '未分类（兜底）'}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>命中关键词：</span>
                          {keywords.length > 0 ? (
                            keywords.map((keyword: string) => (
                              <mark
                                key={keyword}
                                className="rounded bg-primary/15 px-1 py-0.5 font-medium text-primary"
                              >
                                {keyword}
                              </mark>
                            ))
                          ) : (
                            <span className="text-status-warning">无</span>
                          )}
                        </div>
                        <p className="mt-1 break-words text-[11px] text-muted-foreground">
                          {stage.title}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

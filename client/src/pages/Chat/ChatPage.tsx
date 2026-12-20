import React, { useState } from 'react';
import { MessageSquare, Search, Sparkles, Workflow } from 'lucide-react';
import { CardShell, PageHeader } from '@client/src/components/console/shared';
import { ChatPanel } from '@client/src/components/console/ChatPanel';

const CAPABILITIES: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detail: string;
}[] = [
  {
    icon: Sparkles,
    title: '一句话拆链',
    detail: '输入完整诉求，按域与依赖拆成有先后关系的环节，确认后建单。',
  },
  {
    icon: Workflow,
    title: '确认后建单',
    detail: '拆解结果先作为建议展示，点击「确认建单」才真正落成任务链。',
  },
  {
    icon: Search,
    title: '单号查进度',
    detail: '输入 CH-0001 查链进度，或 CH-0001-L2 查具体环节状态。',
  },
];

const EXAMPLE_QUESTIONS: string[] = [
  '新同事下周一入职，把账号、工位、门禁卡、笔记本都办齐',
  '给客户交付一个数据看板，需要数据源对接、看板开发和上线验收',
  '上线前要做一次安全扫描，输出扫描报告并完成整改',
];

const ChatPage: React.FC = () => {
  const [exampleInput, setExampleInput] = useState('');

  return (
    <div className="rise flex flex-col gap-4">
      <PageHeader
        title="对话建单"
        subtitle="规则版拆解，未接模型：一句话说明诉求即可预览拆链结果，确认后生成任务链，也可输入单号查询进度。"
      />

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-3">
          <CardShell className="flex flex-col gap-2.5">
            <h2 className="font-display text-[15px] font-bold text-foreground">能力说明</h2>
            <ul className="space-y-2">
              {CAPABILITIES.map((capability) => {
                const Icon = capability.icon;
                return (
                  <li key={capability.title} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-foreground">{capability.title}</p>
                      <p className="text-[12px] leading-relaxed text-muted-foreground">
                        {capability.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="rounded-[4px] border border-border bg-secondary/50 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
              规则版拆解，未接模型；结果仅作建单建议，建单后可在工作看板重新指派与调整。
            </p>
          </CardShell>

          <CardShell className="flex flex-col gap-2">
            <h2 className="font-display text-[15px] font-bold text-foreground">示例问句</h2>
            <p className="text-[11px] text-muted-foreground">点击示例可填入输入框</p>
            <ul className="space-y-1.5">
              {EXAMPLE_QUESTIONS.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    className="w-full rounded-[4px] border border-border bg-secondary/40 px-2 py-1.5 text-left text-[12px] leading-relaxed text-secondary-foreground transition-colors hover:border-primary/50 hover:bg-accent/60"
                    onClick={() => setExampleInput(question)}
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </CardShell>
        </aside>

        <section className="flex min-h-[520px] flex-col rounded-md border border-border bg-card p-3 shadow-xs lg:h-[calc(100vh-200px)]">
          <div className="mb-2 flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-primary" />
            <h2 className="font-display text-[15px] font-bold text-foreground">对话窗口</h2>
          </div>
          <div className="min-h-[440px] flex-1">
            <ChatPanel initialInput={exampleInput} />
          </div>
        </section>
      </div>
    </div>
  );
};

export default ChatPage;

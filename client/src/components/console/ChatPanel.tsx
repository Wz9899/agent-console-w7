import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import type { ChatMessageInfo } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  createChain,
  getChatHistory,
  getErrorMessage,
  sendChat,
  type EnginePatch,
} from '@client/src/api/console';
import { cn } from '@/lib/utils';

export const ChatPanel: React.FC<{ className?: string; initialInput?: string }> = ({
  className,
  initialInput = '',
}) => {
  const [input, setInput] = useState('');
  const [errorText, setErrorText] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const historyQuery = useQuery({ queryKey: ['chat'], queryFn: getChatHistory });
  const sendMutation = useMutation({
    mutationFn: sendChat,
    retry: false,
    onSuccess: (data) => {
      queryClient.setQueryData(['chat'], { messages: data.messages });
      setErrorText('');
      toast.success('已发送，等待规则版拆解结果');
    },
    onError: (err: unknown) => setErrorText(getErrorMessage(err, '发送失败')),
  });
  const createMutation = useMutation({
    mutationFn: (msg: ChatMessageInfo) =>
      createChain({
        title: msg.meta.suggestion?.title ?? '来自对话的诉求',
        description: '由对话助手创建',
        source: 'chat',
        clientRequestId: msg.id,
        stages: (msg.meta.suggestion?.stages ?? []).map((s) => ({
          title: s.title,
          description: s.description,
          domainKey: s.domainKey,
          dependsOnIndex: s.dependsOnIndex,
        })),
      }),
    retry: false,
    onSuccess: (detail) => {
      setErrorText('');
      const chain = detail.chain;
      queryClient.invalidateQueries({ queryKey: ['chains'] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(`已创建任务链 ${chain.code}`);
      navigate(`/chains/${chain.id}`);
    },
    onError: (err: unknown) => setErrorText(getErrorMessage(err, '建单失败')),
  });

  const messages: ChatMessageInfo[] = historyQuery.data?.messages ?? [];

  useEffect(() => {
    if (initialInput) setInput(initialInput);
  }, [initialInput]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = () => {
    const content = input.trim();
    if (!content || sendMutation.isPending) return;
    setInput('');
    sendMutation.mutate(content);
  };

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <div className="mb-2 flex items-center gap-2 rounded-md border border-border bg-secondary/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        规则版拆解，未接模型；可发一句话建单，或输入 CH-0001 / CH-0001-L2 查状态
      </div>
      <div className="kanban-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {historyQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="ml-auto h-10 w-2/3" />
            <Skeleton className="h-16 w-4/5" />
            <Skeleton className="ml-auto h-10 w-1/2" />
          </div>
        ) : historyQuery.isError ? (
          <div className="space-y-2 rounded-md border border-status-danger/40 bg-status-danger/5 p-3 text-[13px] text-status-danger">
            <p>{getErrorMessage(historyQuery.error, '加载对话失败')}</p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[12px]"
              onClick={() => void historyQuery.refetch()}
            >
              重新加载
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-2 rounded-md border border-dashed border-border p-4 text-[13px] text-muted-foreground">
            <p>
              还没有对话。试试输入「新同事下周一入职，把账号、工位、门禁卡、笔记本都办齐」，或输入已有单据编号查询进度。
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[12px]"
              onClick={() => setInput('新同事下周一入职，把账号、工位、门禁卡、笔记本都办齐')}
            >
              填入示例
            </Button>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[88%] rounded-md border px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words',
                  msg.role === 'user'
                    ? 'border-primary/30 bg-primary/10 text-foreground'
                    : 'border-border bg-card text-foreground',
                )}
              >
                {msg.content}
                {msg.meta?.suggestion ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                    <span className="text-[11px] text-muted-foreground">
                      共 {msg.meta.suggestion.stages.length} 个环节
                    </span>
                    <Button
                      size="sm"
                      className="h-7 text-[12px]"
                      disabled={createMutation.isPending}
                      onClick={() => createMutation.mutate(msg)}
                    >
                      {createMutation.isPending ? '建单中…' : '确认建单'}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
      {errorText ? <p className="mt-2 text-[12px] text-status-danger">{errorText}</p> : null}
      <div className="mt-2 flex items-center gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSend();
          }}
          placeholder="输入一句话诉求或单号…"
          aria-label="对话输入"
          className="h-9 text-[13px]"
        />
        <Button
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label="发送"
          disabled={!input.trim() || sendMutation.isPending}
          onClick={handleSend}
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};

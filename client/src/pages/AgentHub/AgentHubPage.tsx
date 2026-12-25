import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Textarea } from '@client/src/components/ui/textarea';
import { EmptyState, ErrorBlock, PageHeader } from '@client/src/components/console/shared';
import { getErrorMessage, invokeHubAgent, listHubAgents } from '@client/src/api/console';

export default function AgentHubPage() {
  const [question, setQuestion] = useState('23 乘以 47 等于多少？');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const agentsQuery = useQuery({ queryKey: ['agent-hub'], queryFn: listHubAgents });
  const invoke = useMutation({
    mutationFn: (key: string) => invokeHubAgent(key, question),
    onSuccess: (_data, key) => setActiveKey(key),
  });

  const agents = agentsQuery.data ?? [];
  const grouped = useMemo(() => {
    const byWeek = new Map<string, typeof agents>();
    for (const a of agents) {
      const list = byWeek.get(a.week) ?? [];
      list.push(a);
      byWeek.set(a.week, list);
    }
    return [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [agents]);

  if (agentsQuery.isLoading) return <Skeleton className="h-64 w-full" />;
  if (agentsQuery.isError) {
    return <ErrorBlock message={getErrorMessage(agentsQuery.error)} onRetry={() => agentsQuery.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <PageHeader title="作业智能体试跑" subtitle="把学员每周作业包成智能体，在这里逐个调用" />
      <div className="rounded-lg border p-4">
        <Textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          placeholder="输入一个问题，再点右侧某个智能体的试跑"
        />
      </div>
      {agents.length === 0 ? (
        <EmptyState title="还没有登记作业智能体" description="在 agent_hub/manifest.json 里加一条" />
      ) : (
        grouped.map(([week, list]) => (
          <div key={week} className="space-y-2">
            <div className="text-sm font-medium text-muted-foreground">{week}</div>
            <div className="grid gap-2 md:grid-cols-2">
              {list.map((agent) => (
                <div key={agent.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{agent.name}</div>
                      <div className="text-xs text-muted-foreground">{agent.id}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={invoke.isPending}
                      onClick={() => invoke.mutate(agent.id)}
                    >
                      <Play className="mr-1 h-3 w-3" />
                      试跑
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {agent.domains.map((d) => (
                      <Badge key={d} variant="secondary">{d}</Badge>
                    ))}
                    {agent.tags.map((t) => (
                      <Badge key={t} variant="outline">{t}</Badge>
                    ))}
                  </div>
                  {activeKey === agent.id && invoke.data && (
                    <div className="space-y-1 border-t pt-2 text-sm">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{invoke.data.ok ? '成功' : '失败'}</span>
                        <span>{(invoke.data.elapsed_ms / 1000).toFixed(1)}s</span>
                      </div>
                      <div className="whitespace-pre-wrap break-words">
                        {invoke.data.ok ? invoke.data.answer : invoke.data.error}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

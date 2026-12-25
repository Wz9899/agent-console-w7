import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Clock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Textarea } from '@client/src/components/ui/textarea';
import { fmtDateTime } from '@client/src/components/console/shared';
import {
  addAgentMemory,
  attachAgentSkill,
  compareAgentMemory,
  getAgentProfile,
  getErrorMessage,
  listSkillOptions,
  type AgentProfileInfo,
  type CompareMemoryResult,
} from '@client/src/api/console';

const KIND_LABELS: Record<string, string> = { memory: '记忆', refactor: '改造' };

export const AgentProfileSection: React.FC<{ agentId: string }> = ({ agentId }) => {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [skillId, setSkillId] = useState('');
  const [question, setQuestion] = useState('');
  const [compared, setCompared] = useState<CompareMemoryResult | null>(null);

  const profileQuery = useQuery({
    queryKey: ['agent-profile', agentId],
    queryFn: () => getAgentProfile(agentId),
    enabled: !!agentId,
  });
  const skillsQuery = useQuery({ queryKey: ['skill-options'], queryFn: listSkillOptions });

  const invalidate = (): void => {
    queryClient.invalidateQueries({ queryKey: ['agent-profile', agentId] });
    queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
    queryClient.invalidateQueries({ queryKey: ['agent-hub'] });
  };

  const noteMutation = useMutation({
    mutationFn: () => addAgentMemory(agentId, { kind: 'refactor', title: note, content: '' }),
    retry: false,
    onSuccess: () => {
      setNote('');
      invalidate();
      toast.success('已记入进化时间线，版本 +1');
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, '记录失败')),
  });

  const skillMutation = useMutation({
    mutationFn: (id: string) => attachAgentSkill(agentId, id),
    retry: false,
    onSuccess: () => {
      setSkillId('');
      invalidate();
      toast.success('已挂载技能，版本 +1');
    },
    onError: (e: unknown) => toast.error(getErrorMessage(e, '挂载失败')),
  });

  const compareMutation = useMutation({
    mutationFn: () => compareAgentMemory(agentId, question),
    retry: false,
    onSuccess: (data) => setCompared(data),
    onError: (e: unknown) => toast.error(getErrorMessage(e, '对比失败')),
  });

  if (profileQuery.isLoading) return null;
  const profile: AgentProfileInfo | undefined = profileQuery.data;
  if (!profile) return null;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-foreground">智能体档案</h2>
        <span className="tnum text-[12px] text-muted-foreground">
          版本 v{profile.version} · 记忆 {profile.memories.length} 条
        </span>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <div className="rounded-md border border-border bg-card p-3 shadow-xs">
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            宪法（system prompt）
            <Badge variant="secondary">{profile.constitution ? '已有' : '规划中'}</Badge>
          </div>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[12px] text-foreground">
            {profile.constitution || '尚未沉淀，规划中：由工程师维护 agent 的行为准则。'}
          </p>
        </div>
        <div className="rounded-md border border-border bg-card p-3 shadow-xs">
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5" />
            工作流
            <Badge variant="secondary">{profile.workflow ? '已有' : '规划中'}</Badge>
          </div>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[12px] text-foreground">
            {profile.workflow || '尚未沉淀，规划中：这个 agent 处理问题的固定步骤。'}
          </p>
        </div>
      </div>

      <div className="rounded-md border border-border bg-card p-3 shadow-xs">
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          进化时间线
        </div>
        {profile.memories.length === 0 ? (
          <p className="mt-1.5 text-[12px] text-muted-foreground">
            还没有记忆。让他跑一次活，或者手动记一条改造。
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {profile.memories.map((m) => (
              <li key={m.id} className="flex gap-2 text-[12px]">
                <Badge variant={m.kind === 'refactor' ? 'default' : 'secondary'}>
                  {KIND_LABELS[m.kind] ?? m.kind}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div className="break-words text-foreground">{m.title}</div>
                  {m.content ? (
                    <div className="break-words text-muted-foreground">{m.content}</div>
                  ) : null}
                </div>
                <span className="tnum shrink-0 text-muted-foreground">
                  {fmtDateTime(m.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border border-border bg-card p-3 shadow-xs space-y-2">
        <div className="text-[12px] text-muted-foreground">
          记忆前后对比：同一道题跑两遍，看记忆有没有改变回答
        </div>
        <div className="flex gap-2">
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="例：23 乘以 47 等于多少？"
          />
          <Button
            size="sm"
            disabled={question.trim() === '' || compareMutation.isPending}
            onClick={() => compareMutation.mutate()}
          >
            {compareMutation.isPending ? '跑两遍中…' : '跑两遍对比'}
          </Button>
        </div>
        {compared ? (
          <div className="grid gap-2 md:grid-cols-2">
            <div className="rounded-md border border-border p-2">
              <div className="text-[11px] text-muted-foreground">
                不带记忆 · {compared.plain.elapsedMs}ms
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[12px]">
                {compared.plain.answer}
              </p>
            </div>
            <div className="rounded-md border border-border p-2">
              <div className="text-[11px] text-muted-foreground">
                带记忆 · {compared.withMemory.elapsedMs}ms · 记忆：{compared.memoryUsed || '无'}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[12px]">
                {compared.withMemory.answer}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <div className="rounded-md border border-border bg-card p-3 shadow-xs space-y-2">
          <div className="text-[12px] text-muted-foreground">工程师改造：记一条改造笔记</div>
          <Textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例：把回复口径改成必须带依据；减少一轮多余的检索"
          />
          <Button
            size="sm"
            disabled={note.trim() === '' || noteMutation.isPending}
            onClick={() => noteMutation.mutate()}
          >
            记一条改造
          </Button>
        </div>
        <div className="rounded-md border border-border bg-card p-3 shadow-xs space-y-2">
          <div className="text-[12px] text-muted-foreground">工程师改造：挂一条技能</div>
          <Select value={skillId} onValueChange={setSkillId}>
            <SelectTrigger>
              <SelectValue placeholder="选择一个技能" />
            </SelectTrigger>
            <SelectContent>
              {(skillsQuery.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} (v{s.version})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            disabled={skillId === '' || skillMutation.isPending}
            onClick={() => skillMutation.mutate(skillId)}
          >
            挂载技能
          </Button>
        </div>
      </div>
    </section>
  );
};

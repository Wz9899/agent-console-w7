import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { globalSearch } from '@client/src/api/console';
import { Input } from '@client/src/components/ui/input';
import { AGENT_STATUS_LABELS, ISSUE_STATUS_LABELS, MEMBER_ROLE_LABELS, CHAIN_STATUS_LABELS } from '@shared/api.interface';

export const GlobalSearch: React.FC = () => {
  const [raw, setRaw] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQ(raw.trim()), 250);
    return () => clearTimeout(timer);
  }, [raw]);

  const searchQuery = useQuery({
    queryKey: ['search', q],
    queryFn: () => globalSearch(q),
    enabled: q.length > 0,
  });

  const data = searchQuery.data;
  const total =
    (data?.chains.length ?? 0) +
    (data?.issues.length ?? 0) +
    (data?.agents.length ?? 0) +
    (data?.members.length ?? 0) +
    (data?.domains.length ?? 0);

  const go = () => setOpen(false);

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        placeholder="搜索单号、链条、人、智能体、域…"
        aria-label="全局搜索"
        className="h-9 border-sidebar-border bg-background pl-8 text-[13px]"
      />
      {open && q.length > 0 ? (
        <div className="absolute left-0 right-0 top-10 z-50 max-h-96 overflow-y-auto rounded-md border border-border bg-popover p-2 shadow-lg">
          {searchQuery.isLoading ? (
            <p className="px-2 py-1 text-[12px] text-muted-foreground">搜索中…</p>
          ) : searchQuery.isError ? (
            <p className="px-2 py-1 text-[12px] text-status-danger">搜索失败</p>
          ) : total === 0 ? (
            <p className="px-2 py-1 text-[12px] text-muted-foreground">没有匹配结果</p>
          ) : (
            <div className="space-y-2 text-[12px]">
              {data?.chains.length ? (
                <div>
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">任务链</p>
                  {data.chains.map((c) => (
                    <Link key={c.id} to={`/chains/${c.id}`} onClick={go} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted">
                      <span className="code-plate">{c.code}</span>
                      <span className="truncate">{c.title}</span>
                      <span className="ml-auto text-[11px] text-muted-foreground">{CHAIN_STATUS_LABELS[c.status]}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {data?.issues.length ? (
                <div>
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">环节</p>
                  {data.issues.map((i) => (
                    <Link key={i.id} to={`/issues/${i.id}`} onClick={go} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted">
                      <span className="code-plate">{i.code}</span>
                      <span className="truncate">{i.title}</span>
                      <span className="ml-auto text-[11px] text-muted-foreground">{ISSUE_STATUS_LABELS[i.status]}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {data?.members.length ? (
                <div>
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">成员</p>
                  {data.members.map((m) => (
                    <Link key={m.id} to={`/team/member/${m.id}`} onClick={go} className="flex items-center justify-between rounded px-2 py-1 hover:bg-muted">
                      <span>{m.name}</span>
                      <span className="text-[11px] text-muted-foreground">{MEMBER_ROLE_LABELS[m.role]}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {data?.agents.length ? (
                <div>
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">智能体</p>
                  {data.agents.map((a) => (
                    <Link key={a.id} to={`/team/agent/${a.id}`} onClick={go} className="flex items-center justify-between rounded px-2 py-1 hover:bg-muted">
                      <span className="truncate">{a.name}</span>
                      <span className="text-[11px] text-muted-foreground">{AGENT_STATUS_LABELS[a.status]}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {data?.domains.length ? (
                <div>
                  <p className="px-1 pb-1 text-[11px] text-muted-foreground">域</p>
                  {data.domains.map((d) => (
                    <Link key={d.key} to={`/work?domain=${d.key}`} onClick={go} className="flex items-center justify-between rounded px-2 py-1 hover:bg-muted">
                      <span>{d.name}</span>
                      <span className="text-[11px] text-muted-foreground">{d.key}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

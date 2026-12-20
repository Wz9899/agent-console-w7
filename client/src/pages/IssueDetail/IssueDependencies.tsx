import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitBranch } from 'lucide-react';
import type { UpstreamRef } from '@shared/api.interface';
import { CodePlate, StatusBadge } from '@client/src/components/console/shared';
import { Panel } from './Panel';

export interface IssueDependenciesProps {
  upstream: UpstreamRef[];
  downstream: UpstreamRef[];
}

interface DependencyListProps {
  title: string;
  emptyText: string;
  refs: UpstreamRef[];
}

const DependencyList: React.FC<DependencyListProps> = ({ title, emptyText, refs }) => (
  <div className="min-w-0">
    <p className="text-[11px] font-medium text-muted-foreground">
      {title}（{refs.length}）
    </p>
    {refs.length === 0 ? (
      <p className="mt-1.5 text-[12px] text-muted-foreground">{emptyText}</p>
    ) : (
      <ul className="mt-1.5 space-y-1.5">
        {refs.map((item: UpstreamRef) => (
          <li key={item.id}>
            <Link
              to={`/issues/${item.id}`}
              className="flex items-center gap-2 rounded-md border border-border bg-background/50 px-2.5 py-2 text-[13px] transition-colors hover:border-primary/50 hover:bg-accent"
            >
              <CodePlate code={item.code} />
              <span className="min-w-0 flex-1 truncate text-foreground">{item.title}</span>
              <StatusBadge status={item.status} />
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    )}
  </div>
);

export const IssueDependencies: React.FC<IssueDependenciesProps> = ({ upstream, downstream }) => (
  <Panel title="前置 / 下游依赖" icon={<GitBranch className="h-4 w-4" />}>
    <div className="grid gap-3 md:grid-cols-2">
      <DependencyList title="前置依赖" emptyText="无前置依赖，可直接分派。" refs={upstream} />
      <DependencyList title="下游环节" emptyText="无下游环节。" refs={downstream} />
    </div>
  </Panel>
);

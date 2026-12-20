import React from 'react';
import { cn } from '@/lib/utils';

export interface PanelProps {
  title: string;
  icon?: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Panel: React.FC<PanelProps> = ({ title, icon, extra, children, className }) => (
  <section className={cn('rise rounded-md border border-border bg-card p-3 shadow-xs', className)}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        {icon ? <span className="text-muted-foreground">{icon}</span> : null}
        {title}
      </h2>
      {extra ? <div className="flex flex-wrap items-center gap-2">{extra}</div> : null}
    </div>
    <div className="mt-2.5">{children}</div>
  </section>
);

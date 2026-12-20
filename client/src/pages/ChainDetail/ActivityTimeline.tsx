import React, { useMemo, useState } from 'react';
import { ArrowDownUp, History } from 'lucide-react';
import type { ActivityInfo } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import {
  CardShell,
  fmtDateTime,
} from '@client/src/components/console/shared';
import { cn } from '@/lib/utils';
import { ACTIVITY_ACTION_LABELS } from './chain-utils';

type ActivityOrder = 'desc' | 'asc';

interface ActivityTimelineProps {
  activities: ActivityInfo[];
}

function actorDotClass(actorType: ActivityInfo['actorType']): string {
  if (actorType === 'agent') return 'bg-status-info';
  if (actorType === 'system') return 'bg-status-muted';
  return 'bg-primary';
}

export const ActivityTimeline: React.FC<ActivityTimelineProps> = ({ activities }) => {
  const [order, setOrder] = useState<ActivityOrder>('desc');

  const sorted = useMemo<ActivityInfo[]>(() => {
    const list = [...activities];
    list.sort((a: ActivityInfo, b: ActivityInfo) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return order === 'asc' ? diff : -diff;
    });
    return list;
  }, [activities, order]);

  return (
    <CardShell>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-display flex items-center gap-1.5 text-[15px] font-semibold text-foreground">
          <History className="h-4 w-4" />
          活动回放
        </h2>
        {activities.length > 0 ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-[12px]"
            aria-label={order === 'desc' ? '切换为最早在前' : '切换为最新在前'}
            onClick={() => setOrder((prev: ActivityOrder) => (prev === 'desc' ? 'asc' : 'desc'))}
          >
            <ArrowDownUp className="h-3 w-3" />
            {order === 'desc' ? '最新在前' : '最早在前'}
          </Button>
        ) : null}
      </div>

      {sorted.length === 0 ? (
        <p className="py-4 text-center text-[12px] text-muted-foreground">
          暂无活动记录，环节状态变化后会记录在这里。
        </p>
      ) : (
        <ol className="space-y-2.5">
          {sorted.map((activity: ActivityInfo) => (
            <li key={activity.id} className="flex gap-2">
              <span
                className={cn(
                  'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                  actorDotClass(activity.actorType),
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
                  <span className="font-medium text-foreground">{activity.actorName}</span>
                  <span className="text-muted-foreground">
                    {ACTIVITY_ACTION_LABELS[activity.action] ?? activity.action}
                  </span>
                  <span className="tnum ml-auto shrink-0 text-[11px] text-muted-foreground">
                    {fmtDateTime(activity.createdAt)}
                  </span>
                </div>
                {activity.detail ? (
                  <p className="mt-0.5 break-words text-[12px] text-muted-foreground">
                    {activity.detail}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </CardShell>
  );
};

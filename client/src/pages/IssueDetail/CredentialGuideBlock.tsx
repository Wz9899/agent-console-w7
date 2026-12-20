import React from 'react';
import type { CredentialRequirement } from '@shared/api.interface';
import { getCredentialGuide, validateCredentialValue } from '@shared/credential-guide';
import { cn } from '@/lib/utils';

export interface CredentialGuideBlockProps {
  req: CredentialRequirement;
  value?: string;
  compact?: boolean;
  showLiveStatus?: boolean;
}

export const CredentialGuideBlock: React.FC<CredentialGuideBlockProps> = ({
  req,
  value,
  compact = false,
  showLiveStatus = false,
}) => {
  const guide = getCredentialGuide(req);
  const validation = showLiveStatus && value !== undefined
    ? validateCredentialValue(req, value)
    : null;

  return (
    <div
      className={cn(
        'space-y-1 rounded-md border border-border bg-muted/35 text-[11px] leading-relaxed',
        compact ? 'p-2' : 'p-2.5',
      )}
    >
      <p className="break-words text-muted-foreground">
        <span className="font-medium text-foreground">填什么：</span>
        {guide.fillWhat}
      </p>
      <p className="break-words text-muted-foreground">
        <span className="font-medium text-foreground">怎么算合格：</span>
        {guide.acceptance}
      </p>
      <p className="break-words text-status-danger/90">
        <span className="font-medium text-foreground">不合格示例：</span>
        {guide.badExample}
      </p>
      {validation ? (
        <p
          className={cn(
            'font-medium',
            validation.ok ? 'text-status-success' : 'text-status-warning',
          )}
        >
          {validation.ok ? '当前填写符合规范' : `待补齐：${validation.reason}`}
        </p>
      ) : null}
    </div>
  );
};

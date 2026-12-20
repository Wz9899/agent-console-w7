import React from 'react';
import { Link2, PowerOff, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  CREDENTIAL_SOURCE_LABELS,
  type CredentialRequirement,
  type CredentialSource,
  type CredentialValue,
} from '@shared/api.interface';
import { credentialRequirementsEqual, isCredentialSatisfied } from '@shared/credential-guide';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { cn } from '@/lib/utils';
import { GateBar, fmtDateTime } from '@client/src/components/console/shared';
import { Panel } from './Panel';
import { CredentialGuideBlock } from './CredentialGuideBlock';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

export interface CredentialGateProps {
  required: CredentialRequirement[];
  credentials: CredentialValue[];
  editor?: React.ReactNode;
  domainDefaults?: CredentialRequirement[];
  disabledKeys?: string[];
  canEdit?: boolean;
  onDisable?: (requirement: CredentialRequirement) => void;
  onEnable?: (key: string) => void;
  pendingKey?: string | null;
}

const isSourceConnected = (source: CredentialSource): boolean => source === 'manual';

export const CredentialGate: React.FC<CredentialGateProps> = ({
  required,
  credentials,
  editor,
  domainDefaults = [],
  disabledKeys = [],
  canEdit = false,
  onDisable,
  onEnable,
  pendingKey = null,
}) => {
  const isFilled = (req: CredentialRequirement): boolean =>
    credentials.some(
      (item: CredentialValue) =>
        item.key === req.key && isCredentialSatisfied(req, item.value, item.link),
    );
  const filledCount: number = required.filter((req: CredentialRequirement) => isFilled(req)).length;
  const missingCount: number = required.length - filledCount;
  const inheritedKeys = new Set<string>(
    domainDefaults
      .filter((base: CredentialRequirement) =>
        required.some(
          (req: CredentialRequirement) =>
            req.key === base.key && credentialRequirementsEqual(req, base),
        ),
      )
      .map((base: CredentialRequirement) => base.key),
  );
  const disabledInherited: CredentialRequirement[] = domainDefaults.filter(
    (base: CredentialRequirement) => disabledKeys.includes(base.key),
  );

  const extra = (
    <span className="flex flex-wrap items-center gap-2">
      {editor}
      <GateBar required={required} values={credentials} />
      {required.length > 0 ? (
        <span
          className={cn(
            'tnum text-[11px] font-medium',
            missingCount > 0 ? 'text-status-danger' : 'text-status-success',
          )}
        >
          {missingCount > 0
            ? `已提交 ${filledCount}/${required.length} · 缺失 ${missingCount} 项`
            : `已提交 ${filledCount}/${required.length} · 凭证齐全`}
        </span>
      ) : null}
    </span>
  );

  return (
    <Panel title="凭证门禁" icon={<ShieldCheck className="h-4 w-4" />} extra={extra}>
      {required.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {disabledInherited.length > 0
            ? '本环节当前无生效凭证（继承凭证已全部停用）。'
            : '本环节无需凭证，无凭证门禁拦截。'}
        </p>
      ) : (
        <ul className="space-y-2">
          {required.map((req: CredentialRequirement) => {
            const source: CredentialSource = req.source ?? 'manual';
            const connected: boolean = isSourceConnected(source);
            const filled: boolean = isFilled(req);
            const inherited: boolean = inheritedKeys.has(req.key);
            return (
              <li
                key={req.key}
                className="rounded-md border border-border bg-background/50 p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-medium text-foreground">{req.name}</span>
                    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {req.key}
                    </code>
                    <Badge variant="outline" className="rounded-full text-[11px] font-normal">
                      {CREDENTIAL_SOURCE_LABELS[source]}
                    </Badge>
                    {inherited ? (
                      <Badge variant="outline" className="rounded-full text-[11px] font-normal">
                        继承域默认
                      </Badge>
                    ) : null}
                    {connected ? null : (
                      <span className="inline-flex items-center rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] font-medium text-status-warning">
                        待接入
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {canEdit && inherited ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 px-2 text-[11px] text-status-danger"
                        disabled={pendingKey === req.key}
                        aria-label={`停用 ${req.name}`}
                        onClick={() => onDisable?.(req)}
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        {pendingKey === req.key ? '停用中...' : '停用'}
                      </Button>
                    ) : null}
                    <span
                      className={cn(
                        'shrink-0 text-[11px] font-medium',
                        filled ? 'text-status-success' : 'text-status-danger',
                      )}
                    >
                      {filled ? '已提交' : '缺失'}
                    </span>
                  </div>
                </div>
                {req.hint ? (
                  <p className="mt-1 break-words text-[12px] text-muted-foreground">{req.hint}</p>
                ) : null}
                <div className="mt-2">
                  <CredentialGuideBlock req={req} compact />
                </div>
                {connected ? null : (
                  <p className="mt-1 text-[11px] text-status-warning">
                    该来源未接通（待接入），当前可按人工填写规范提交。
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {disabledInherited.length > 0 ? (
        <div className="mt-3 space-y-2 rounded-md border border-dashed border-border bg-muted/30 p-2.5">
          <p className="text-[12px] font-medium text-muted-foreground">
            已停用继承凭证（{disabledInherited.length}）
          </p>
          <ul className="space-y-1.5">
            {disabledInherited.map((req: CredentialRequirement) => (
              <li
                key={req.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-2"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-medium text-foreground">{req.name}</span>
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {req.key}
                  </code>
                  <Badge variant="outline" className="rounded-full text-[11px] font-normal">
                    已停用
                  </Badge>
                </div>
                {canEdit ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2 text-[11px]"
                    disabled={pendingKey === req.key}
                    aria-label={`启用 ${req.name}`}
                    onClick={() => onEnable?.(req.key)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {pendingKey === req.key ? '启用中...' : '启用'}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {credentials.length > 0 ? (
        <div className="mt-3 space-y-2">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <Link2 className="h-3.5 w-3.5" />
            已提交凭证（{credentials.length}）
          </p>
          {credentials.map((item: CredentialValue) => (
            <div
              key={item.key}
              className="rounded-md border border-border bg-background/50 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-medium text-foreground">{item.name}</span>
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {item.key}
                  </code>
                </div>
                <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                  {item.submittedBy || '—'} · {fmtDateTime(item.submittedAt)}
                </span>
              </div>
              {item.value ? (
                <p className="mt-1 break-all rounded bg-muted/60 px-2 py-1 text-[12px] text-foreground">
                  {item.value}
                </p>
              ) : null}
              {item.link ? (
                <UniversalLink
                  to={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block break-all text-[12px] text-status-info underline underline-offset-2 hover:text-primary"
                >
                  {item.link}
                </UniversalLink>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </Panel>
  );
};

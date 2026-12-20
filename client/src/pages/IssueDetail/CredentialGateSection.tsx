import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  CredentialRequirement,
  DomainInfo,
  IssueDetailResponse,
  IssueInfo,
} from '@shared/api.interface';
import {
  getErrorMessage,
  updateIssueCredentialRequirements,
} from '@client/src/api/console';
import { useRolePreview } from '@client/src/components/console/role-preview';
import { CredentialGate } from './CredentialGate';
import { CredentialRequirementEditor } from './CredentialRequirementEditor';

interface DisableVariables {
  disabledKeys: string[];
  key: string;
  successText: string;
}

export interface CredentialGateSectionProps {
  issue: IssueInfo;
  domain: DomainInfo | undefined;
  canEdit: boolean;
}

export const CredentialGateSection: React.FC<CredentialGateSectionProps> = ({
  issue,
  domain,
  canEdit,
}) => {
  const queryClient = useQueryClient();
  const { guardWrite } = useRolePreview();
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const disabledMutation = useMutation({
    mutationFn: (variables: DisableVariables) =>
      updateIssueCredentialRequirements(issue.id, {
        disabledCredentialKeys: variables.disabledKeys,
      }),
    retry: false,
    onSuccess: (detail: IssueDetailResponse, variables: DisableVariables) => {
      setPendingKey(null);
      queryClient.setQueryData(['issue', issue.id], detail);
      queryClient.invalidateQueries({ queryKey: ['issue', issue.id] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['chain', issue.chainId] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(variables.successText);
    },
    onError: (error: unknown) => {
      setPendingKey(null);
      toast.error(getErrorMessage(error, '更新凭证停用状态失败'));
    },
  });

  const handleDisable = (requirement: CredentialRequirement): void => {
    if (disabledMutation.isPending) return;
    if (!guardWrite()) return;
    setPendingKey(requirement.key);
    const nextKeys = Array.from(
      new Set([...issue.disabledCredentials, requirement.key]),
    );
    disabledMutation.mutate({
      disabledKeys: nextKeys,
      key: requirement.key,
      successText: `已停用继承凭证「${requirement.name}」，门禁按停用后合并结果执行`,
    });
  };

  const handleEnable = (key: string): void => {
    if (disabledMutation.isPending) return;
    if (!guardWrite()) return;
    setPendingKey(key);
    const requirement = (domain?.credentials ?? []).find(
      (item: CredentialRequirement) => item.key === key,
    );
    const nextKeys = issue.disabledCredentials.filter(
      (item: string) => item !== key,
    );
    disabledMutation.mutate({
      disabledKeys: nextKeys,
      key,
      successText: `已启用继承凭证「${requirement?.name ?? key}」`,
    });
  };

  return (
    <CredentialGate
      required={issue.credentialsRequired}
      credentials={issue.credentials}
      domainDefaults={domain?.credentials ?? []}
      disabledKeys={issue.disabledCredentials}
      canEdit={canEdit}
      onDisable={handleDisable}
      onEnable={handleEnable}
      pendingKey={pendingKey}
      editor={
        <CredentialRequirementEditor
          issue={issue}
          domain={domain}
          canEdit={canEdit}
        />
      }
    />
  );
};

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  isMemberRole,
  MEMBER_ROLE_LABELS,
  type ConsolePermissions,
  type MemberInfo,
  type MemberRole,
} from '@shared/api.interface';
import { setPreviewReadOnly } from '@client/src/api/http';

export const PREVIEW_ROLE_ORDER: MemberRole[] = ['admin', 'leader', 'engineer', 'requester'];

const ROLE_STORAGE_KEY = 'miaoda-role-preview';

function buildPermissions(role: MemberRole): ConsolePermissions {
  return {
    role,
    canManage: role === 'admin',
    canApprove: role === 'leader' || role === 'admin',
    canDispatch: role === 'admin' || role === 'leader',
    canManageAgents: role === 'admin',
    canSeeAll: role === 'admin',
  };
}

export interface RolePreviewValue {
  actualRole: MemberRole | null;
  actualMemberName: string;
  effectiveRole: MemberRole | null;
  effectivePermissions: ConsolePermissions | null;
  isPreviewMode: boolean;
  notice: string;
  setPreviewRole: (role: MemberRole) => void;
  guardWrite: () => boolean;
}

const RolePreviewContext = createContext<RolePreviewValue | null>(null);

export const RolePreviewProvider: React.FC<{
  actualMember: MemberInfo | null | undefined;
  children: React.ReactNode;
}> = ({ actualMember, children }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramRole = searchParams.get('previewRole');
  const actualRole: MemberRole | null = actualMember?.role ?? null;
  const actualMemberName: string = actualMember?.name ?? '';

  const [selectedRole, setSelectedRole] = useState<MemberRole | null>(() => {
    if (paramRole && isMemberRole(paramRole)) return paramRole;
    if (typeof window !== 'undefined') {
      const saved: string | null = window.sessionStorage.getItem(ROLE_STORAGE_KEY);
      if (saved && isMemberRole(saved)) return saved;
    }
    return null;
  });

  useEffect(() => {
    if (paramRole && isMemberRole(paramRole) && paramRole !== selectedRole) {
      setSelectedRole(paramRole);
    }
  }, [paramRole, selectedRole]);

  useEffect(() => {
    if (!selectedRole && actualRole) setSelectedRole(actualRole);
  }, [selectedRole, actualRole]);

  const effectiveRole: MemberRole | null = selectedRole ?? actualRole;
  const effectivePermissions = useMemo<ConsolePermissions | null>(
    () => (effectiveRole ? buildPermissions(effectiveRole) : null),
    [effectiveRole],
  );
  const isPreviewMode: boolean =
    actualRole !== null && effectiveRole !== null && effectiveRole !== actualRole;
  const actualRoleLabel: string = actualRole ? MEMBER_ROLE_LABELS[actualRole] : '管理员';
  const notice = `视角预览 · 仅裁剪界面权限，当前登录账号仍是${actualRoleLabel}${actualMemberName}，所有写操作记在管理员名下`;

  useEffect(() => {
    setPreviewReadOnly(isPreviewMode, notice);
    return () => setPreviewReadOnly(false, '');
  }, [isPreviewMode, notice]);

  const setPreviewRole = (role: MemberRole): void => {
    setSelectedRole(role);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(ROLE_STORAGE_KEY, role);
    }
    const next = new URLSearchParams(searchParams);
    if (role === actualRole) next.delete('previewRole');
    else next.set('previewRole', role);
    setSearchParams(next, { replace: true });
  };

  const guardWrite = (): boolean => {
    if (!isPreviewMode) return true;
    toast.info(notice);
    return false;
  };

  const value: RolePreviewValue = {
    actualRole,
    actualMemberName,
    effectiveRole,
    effectivePermissions,
    isPreviewMode,
    notice,
    setPreviewRole,
    guardWrite,
  };

  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
};

export function useRolePreview(): RolePreviewValue {
  const context = useContext(RolePreviewContext);
  if (!context) {
    return {
      actualRole: null,
      actualMemberName: '',
      effectiveRole: null,
      effectivePermissions: null,
      isPreviewMode: false,
      notice: '',
      setPreviewRole: () => undefined,
      guardWrite: () => true,
    };
  }
  return context;
}

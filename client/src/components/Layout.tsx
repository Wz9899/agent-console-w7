import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAppInfo } from '@lark-apaas/client-toolkit/hooks/useAppInfo';
import {
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  Eye,
  GitBranch,
  History,
  Inbox,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Play,
  Plus,
  Settings,
  SquareKanban,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { getInbox, getMe } from '@client/src/api/console';
import {
  MEMBER_ROLE_LABELS,
  type MeResponse,
  type MemberRole,
} from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@client/src/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@client/src/components/ui/dropdown-menu';
import { ChatPanel } from '@client/src/components/console/ChatPanel';
import {
  PREVIEW_ROLE_ORDER,
  RolePreviewProvider,
  useRolePreview,
} from '@client/src/components/console/role-preview';
import { GlobalSearch } from '@client/src/components/GlobalSearch';
import { cn } from '@/lib/utils';
import { Image } from '@client/src/components/ui/image';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  match?: (pathname: string, params: URLSearchParams) => boolean;
}

const NAV_BY_ROLE: Record<MemberRole, NavItem[]> = {
  admin: [
    { to: '/', label: '跨域总览', icon: LayoutDashboard },
    { to: '/inbox', label: '收件箱', icon: Inbox },
    { to: '/work', label: '工作', icon: SquareKanban },
    { to: '/panorama', label: '链全景', icon: GitBranch },
    { to: '/team', label: '团队', icon: Users },
    { to: '/agents', label: '能力目录', icon: Bot },
    { to: '/agent-hub', label: '作业试跑', icon: Play },
    { to: '/onboarding', label: '批量接入', icon: Plus },
    { to: '/skills', label: '技能库', icon: BookOpen },
    { to: '/reports', label: '报表', icon: BarChart3 },
    { to: '/automations', label: '自动化', icon: Workflow },
    { to: '/chat', label: '对话', icon: MessageSquare },
    { to: '/audit', label: '回放与审计', icon: History },
    { to: '/settings', label: '设置', icon: Settings },
  ],
  leader: [
    { to: '/inbox', label: '审批', icon: Inbox },
    { to: '/panorama', label: '链全景', icon: GitBranch },
    { to: '/team', label: '团队', icon: Users },
  ],
  engineer: [
    { to: '/', label: '跨域总览', icon: LayoutDashboard },
    { to: '/inbox', label: '收件箱', icon: Inbox },
    { to: '/work', label: '工作', icon: SquareKanban },
    { to: '/panorama', label: '链全景', icon: GitBranch },
    { to: '/team', label: '团队', icon: Users },
    { to: '/agents', label: '能力目录', icon: Bot },
    { to: '/agent-hub', label: '作业试跑', icon: Play },
    { to: '/skills', label: '技能库', icon: BookOpen },
    { to: '/reports', label: '报表', icon: BarChart3 },
    { to: '/chat', label: '对话', icon: MessageSquare },
    { to: '/audit', label: '回放与审计', icon: History },
  ],
  requester: [
    {
      to: '/work?new=1',
      label: '提单',
      icon: Plus,
      match: (pathname: string, params: URLSearchParams) =>
        pathname === '/work' && params.get('new') === '1',
    },
    {
      to: '/work?view=mine',
      label: '我的诉求',
      icon: SquareKanban,
      match: (pathname: string, params: URLSearchParams) =>
        pathname === '/work' && params.get('view') === 'mine',
    },
    { to: '/panorama', label: '链全景', icon: GitBranch },
    { to: '/inbox', label: '收件箱', icon: Inbox },
  ],
};

const isNavActive = (item: NavItem, pathname: string, params: URLSearchParams): boolean => {
  if (item.match) return item.match(pathname, params);
  if (item.to === '/') return pathname === '/';
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
};

const SidebarContent: React.FC<{
  unread: number;
  appName: string;
  appLogo: string;
  onNavigate: () => void;
}> = ({ unread, appName, appLogo, onNavigate }) => {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const {
    actualRole,
    actualMemberName,
    effectiveRole,
    isPreviewMode,
    notice,
    setPreviewRole,
  } = useRolePreview();
  const navItems: NavItem[] = NAV_BY_ROLE[effectiveRole ?? 'admin'];
  const actualRoleLabel: string = actualRole ? MEMBER_ROLE_LABELS[actualRole] : '管理员';

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2 border-b border-sidebar-border px-4 py-3">
        {appLogo ? (
          <Image src={appLogo} alt="" className="h-7 w-7 rounded-[4px] object-cover" />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-primary font-display text-sm font-bold text-primary-foreground">
            {(appName || '台').slice(0, 1)}
          </span>
        )}
        <div className="min-w-0">
          <p className="font-display truncate text-[14px] font-bold leading-tight">
            {appName || '智能体总台'}
          </p>
          <p className="truncate text-[11px] text-sidebar-foreground/60">人机混编 · 工单链</p>
        </div>
      </div>

      <div className="space-y-1.5 border-b border-sidebar-border px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-sidebar-foreground/85">
          <Eye className="h-3.5 w-3.5" />
          角色视角
          {isPreviewMode ? (
            <span className="rounded-full border border-status-warning/50 bg-status-warning/15 px-1.5 py-0.5 text-[10px] text-status-warning">
              只读预览
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="角色视角切换器">
          {PREVIEW_ROLE_ORDER.map((role: MemberRole) => (
            <button
              key={role}
              type="button"
              aria-pressed={effectiveRole === role}
              className={cn(
                'rounded-[3px] border px-1.5 py-1 text-[11px] transition-colors',
                effectiveRole === role
                  ? 'border-sidebar-primary bg-sidebar-primary text-sidebar-primary-foreground'
                  : 'border-sidebar-border bg-sidebar-accent/35 text-sidebar-foreground/75 hover:bg-sidebar-accent',
              )}
              onClick={() => setPreviewRole(role)}
            >
              {MEMBER_ROLE_LABELS[role]}
            </button>
          ))}
        </div>
        <p className="text-[10px] leading-relaxed text-sidebar-foreground/65">{notice}</p>
      </div>

      <nav className="kanban-scroll flex-1 overflow-y-auto px-2 py-3" aria-label="主导航">
        <ul className="space-y-0.5">
          {navItems.map((item: NavItem) => {
            const Icon = item.icon;
            const active: boolean = isNavActive(item, location.pathname, searchParams);
            return (
              <li key={`${item.to}-${item.label}`}>
                <Link
                  to={item.to}
                  onClick={onNavigate}
                  className={cn(
                    'flex items-center gap-2.5 rounded-[4px] border-l-[3px] px-2.5 py-2 text-[13px] transition-colors',
                    active
                      ? 'border-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                      : 'border-transparent text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {item.to === '/inbox' && unread > 0 ? (
                    <span className="tnum rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3 text-[11px] text-sidebar-foreground/60">
        <p className="truncate text-sidebar-foreground/85">
          当前视角：{effectiveRole ? MEMBER_ROLE_LABELS[effectiveRole] : '—'}
        </p>
        <p className="truncate">
          实际账号：{actualRoleLabel}
          {actualMemberName}
        </p>
      </div>
    </div>
  );
};

const LayoutShell: React.FC<{ me: MeResponse | undefined }> = ({ me }) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const { appName, appLogo } = useAppInfo();
  const { effectiveRole, isPreviewMode } = useRolePreview();

  const [inboxReady, setInboxReady] = useState(false);
  useEffect(() => {
    const timer: number = window.setTimeout(() => setInboxReady(true), 350);
    return () => window.clearTimeout(timer);
  }, []);
  const inboxQuery = useQuery({
    queryKey: ['inbox'],
    queryFn: getInbox,
    enabled: inboxReady,
    refetchInterval: 60000,
  });
  const unread = inboxQuery.data?.unreadCount ?? 0;
  const canCreateChain: boolean = effectiveRole === 'requester' || effectiveRole === 'admin';
  const showChatButton: boolean = effectiveRole === 'admin' || effectiveRole === 'engineer';
  const showReportEntry: boolean = effectiveRole === 'admin' || effectiveRole === 'engineer';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <aside className="hidden w-56 shrink-0 lg:block">
        <SidebarContent
          unread={unread}
          appName={appName}
          appLogo={appLogo}
          onNavigate={() => undefined}
        />
      </aside>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 max-w-[80%]">
            <SidebarContent
              unread={unread}
              appName={appName}
              appLogo={appLogo}
              onNavigate={() => setMobileNavOpen(false)}
            />
            <Button
              size="icon"
              variant="ghost"
              aria-label="关闭导航"
              className="absolute right-2 top-2 h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent"
              onClick={() => setMobileNavOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-2 lg:px-4">
          <Button
            size="icon"
            variant="ghost"
            aria-label="打开导航"
            className="h-8 w-8 lg:hidden"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="hidden h-8 max-w-40 gap-1 text-[12px] sm:inline-flex"
              >
                <span className="truncate">
                  {me?.member.domains.length ? `${me.member.domains.length} 个域` : '工作区'}
                </span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <div className="px-2 py-1.5 text-[11px] text-muted-foreground">
                当前工作区：全公司跨工种
              </div>
              <DropdownMenuItem asChild>
                <Link to="/work">查看全部环节</Link>
              </DropdownMenuItem>
              {showReportEntry ? (
                <DropdownMenuItem asChild>
                  <Link to="/reports">按域查看报表</Link>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="hidden flex-1 md:flex">
            <GlobalSearch />
          </div>
          <div className="flex-1 md:hidden" />
          {isPreviewMode ? (
            <span className="hidden rounded-full border border-status-warning/50 bg-status-warning/10 px-2 py-0.5 text-[11px] text-status-warning xl:inline-flex">
              只读视角预览
            </span>
          ) : null}
          {canCreateChain ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="h-8 gap-1 text-[12px]">
                  <Plus className="h-4 w-4" />
                  新建
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem asChild>
                  <Link to="/work?new=1">新建诉求</Link>
                </DropdownMenuItem>
                {effectiveRole === 'admin' ? (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to="/agents?new=1">新建智能体</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/skills?new=1">新建技能</Link>
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </header>
        <div className="overflow-hidden md:hidden">
          <div className="border-b border-border bg-card px-3 py-2">
            <GlobalSearch />
          </div>
        </div>
        <main className="kanban-scroll flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6">
          <Outlet />
        </main>
      </div>

      {showChatButton ? (
        <>
          <Button
            size="icon"
            aria-label="打开对话"
            className="fixed bottom-5 right-5 z-40 h-12 w-12 rounded-full shadow-lg"
            onClick={() => setChatOpen(true)}
          >
            <MessageSquare className="h-5 w-5" />
          </Button>
          <Dialog open={chatOpen} onOpenChange={setChatOpen}>
            <DialogContent className="flex h-[560px] max-h-[85vh] w-[94vw] max-w-md flex-col p-4">
              <DialogHeader className="mb-1">
                <DialogTitle className="font-display text-base">对话建单</DialogTitle>
              </DialogHeader>
              <div className="min-h-0 flex-1">
                <ChatPanel />
              </div>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
};

const Layout: React.FC = () => {
  const meQuery = useQuery({ queryKey: ['me'], queryFn: getMe });
  return (
    <RolePreviewProvider actualMember={meQuery.data?.member}>
      <LayoutShell me={meQuery.data} />
    </RolePreviewProvider>
  );
};

export default Layout;

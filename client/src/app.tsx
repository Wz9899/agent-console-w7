import React, { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import NotFound from './pages/NotFound/NotFound';
import HomePage from './pages/Home/HomePage';
import { Skeleton } from '@client/src/components/ui/skeleton';

const InboxPage = lazy(() => import('./pages/Inbox/InboxPage'));
const WorkPage = lazy(() => import('./pages/Work/WorkPage'));
const ChainDetailPage = lazy(() => import('./pages/ChainDetail/ChainDetailPage'));
const PanoramaPage = lazy(() => import('./pages/Panorama/PanoramaPage'));
const HandoverPage = lazy(() => import('./pages/Handover/HandoverPage'));
const IssueDetailPage = lazy(() => import('./pages/IssueDetail/IssueDetailPage'));
const TeamPage = lazy(() => import('./pages/Team/TeamPage'));
const MemberDetailPage = lazy(() => import('./pages/MemberDetail/MemberDetailPage'));
const AgentDetailPage = lazy(() => import('./pages/AgentDetail/AgentDetailPage'));
const AgentsPage = lazy(() => import('./pages/Agents/AgentsPage'));
const AgentHubPage = lazy(() => import('./pages/AgentHub/AgentHubPage'));
const OnboardingPage = lazy(() => import('./pages/Onboarding/OnboardingPage'));
const SkillsPage = lazy(() => import('./pages/Skills/SkillsPage'));
const ReportsPage = lazy(() => import('./pages/Reports/ReportsPage'));
const AutomationsPage = lazy(() => import('./pages/Automations/AutomationsPage'));
const ChatPage = lazy(() => import('./pages/Chat/ChatPage'));
const AuditPage = lazy(() => import('./pages/Audit/AuditPage'));
const SettingsPage = lazy(() => import('./pages/Settings/SettingsPage'));

const PageFallback: React.FC = () => (
  <div className="space-y-4">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-4 w-72" />
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
    <Skeleton className="h-56 w-full" />
  </div>
);

const page = (node: React.ReactNode) => <Suspense fallback={<PageFallback />}>{node}</Suspense>;

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="inbox" element={page(<InboxPage />)} />
        <Route path="work" element={page(<WorkPage />)} />
        <Route path="chains/:id" element={page(<ChainDetailPage />)} />
        <Route path="chains/:id/handover" element={page(<HandoverPage />)} />
        <Route path="panorama" element={page(<PanoramaPage />)} />
        <Route path="issues/:id" element={page(<IssueDetailPage />)} />
        <Route path="team" element={page(<TeamPage />)} />
        <Route path="team/member/:id" element={page(<MemberDetailPage />)} />
        <Route path="team/agent/:id" element={page(<AgentDetailPage />)} />
        <Route path="agents" element={page(<AgentsPage />)} />
        <Route path="agent-hub" element={page(<AgentHubPage />)} />
        <Route path="onboarding" element={page(<OnboardingPage />)} />
        <Route path="skills" element={page(<SkillsPage />)} />
        <Route path="reports" element={page(<ReportsPage />)} />
        <Route path="automations" element={page(<AutomationsPage />)} />
        <Route path="chat" element={page(<ChatPage />)} />
        <Route path="audit" element={page(<AuditPage />)} />
        <Route path="settings" element={page(<SettingsPage />)} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;

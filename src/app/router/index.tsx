import { createBrowserRouter } from 'react-router-dom'
import { RedirectParamPreserveQuery, RedirectPreserveQuery } from './RedirectPreserveQuery'
import { RouteErrorBoundary, RouteFrame } from './RouteFrame'
import { AppLayout } from '../layouts/AppLayout'
import { HomeRedirect, RoleRoute } from '../../features/auth/components/RoleRoute'
import { SupervisorExecutionRoute } from '../../features/supervisors/components/SupervisorExecutionRoute'
import { ReviewerMeetingRoute } from '../../features/review-gates/components/ReviewerMeetingRoute'
import { MentorExecutionRoute } from '../../features/mentors/components/MentorExecutionRoute'
import { ActiveStudentProjectRoute } from '../../features/projects/components/ActiveStudentProjectRoute'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ProtectedRoute } from '../../features/auth/components/ProtectedRoute'
import { AcademicWorkflowGate, StudentJourneyProvider } from '../context'
import { env } from '../config/env'
import { DepartmentProjectLayout } from '../../features/department/components/DepartmentProjectLayout'
import { DepartmentAcademicScopeRoute } from '../../features/department/components/DepartmentAcademicScopeRoute'
import { ChatPage } from '../../features/chat/ChatPage'
import { DepartmentDocumentsPage } from '../../features/department-documents/DepartmentDocumentsPage'
import {
  LecturerWorkspacePage,
  LecturerAvailabilityPage,
  SupervisorProjectWorkspacePage,
  SupervisorFinalSubmissionPage,
  SupervisorProjectResultPage,
  MentorProjectWorkspacePage,
  OverviewPage,
  StudentProfileTeamPage,
  StudentReferenceRubricsPage,
  ProjectPeerContributionPage,
  TaskBoardPage,
  TaskDetailPage,
  ProgressReportsPage,
  MeetingsPage,
  CreateMeetingPage,
  MeetingDetailPage,
  MeetingVideoRoomPage,
  ProgressReportDetailPage,
  ProjectLifecyclePage,
  MilestoneDetailPage,
  GanttPage,
  TeamManagementPage,
  TopicCataloguePage,
  ProjectRegistrationFormPage,
  ProjectReviewStatusPage,
  SupervisorSelectionPage,
  LoginPage,
  ForgotPasswordPage,
  ProfileSecurityPage,
  ResetPasswordPage,
  ProfilePage,
  AcademicStructurePage,
  AcademicGovernancePage,
  ProjectPeriodCatalogPage,
  PeriodPolicyManagementPage,
  AdminWorkspacePage,
  AdminRbacPage,
  AdminUserDetailPage,
  AiTelemetryDashboardPage,
  ProjectReviewPage,
  ProjectGovernancePage,
  SupervisorMonitoringPage,
  TopicManagementPage,
  RegistrationSourcePage,
  DeliverablesPage,
  ResultPublicationPage,
  NotificationsPage,
  SupervisorDashboardPage,
  FinalRequirementsPage,
  FinalSubmissionViewerPage,
  StudentFinalSubmissionPage,
  StudentProjectResultPage,
  ProjectContributionsPage,
  ProjectFilesPage,
  ProjectAiPage,
  ProjectWorkingAgreementPage,
  RoomPlannerPage,
  DepartmentProjectRiskPage,
  DepartmentWorkspacePage,
  DepartmentStudentsPage,
  DepartmentStudentDetailPage,
  DepartmentAcademicSetupPage,
  DepartmentStageReviewsPage,
  DepartmentCouncilProposalsPage,
  ArchivedProjectsPage,
  ProjectArchiveViewPage,
  CalendarAttentionPage,
  ReviewGateGovernancePage,
  StudentReviewTimelinePage,
  AssignedGateReviewPage,
  AcademicAssistantPage,
} from './lazy-pages'

export const appRouter = createBrowserRouter([
  {
    element: <RouteFrame />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      {
        element: (
          <ProtectedRoute>
            <AcademicWorkflowGate>
              <StudentJourneyProvider>
                <AppLayout />
              </StudentJourneyProvider>
            </AcademicWorkflowGate>
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'profile/security', element: <ProfileSecurityPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'calendar', element: <CalendarAttentionPage /> },
          { path: 'messages/:conversationId?', element: <ChatPage /> },
          ...(env.academicAiAssistantEnabled
            ? [
                {
                  element: <RoleRoute allowed={['student', 'lecturer', 'department', 'admin']} />,
                  children: [{ path: 'academic/assistant', element: <AcademicAssistantPage /> }],
                },
              ]
            : []),

          // STUDENT — Option A Balanced Navigation (14 items + unified wrappers + soft redirects)
          {
            element: <RoleRoute allowed={['student']} />,
            children: [
              { path: 'project/home', element: <OverviewPage /> },
              { path: 'project/profile-team', element: <StudentProfileTeamPage /> },
              { path: 'project/stages', element: <StudentReviewTimelinePage /> },
              { path: 'project/rubrics', element: <StudentReferenceRubricsPage /> },
              { path: 'project/peer-contribution', element: <ProjectPeerContributionPage /> },
              { path: 'project/final-handover', element: <StudentFinalSubmissionPage /> },
              { path: 'project/result', element: <StudentProjectResultPage /> },

              // Soft redirects from legacy / retired duplicate URLs (preserving query & hash)
              { path: 'project/workspace', element: <RedirectPreserveQuery to="/project/home" /> },
              { path: 'project/overview', element: <RedirectPreserveQuery to="/project/home" /> },
              { path: 'project/timeline', element: <RedirectPreserveQuery to="/project/stages" /> },
              { path: 'project/review-gates', element: <RedirectPreserveQuery to="/project/stages" /> },
              { path: 'project/peer-evaluation', element: <RedirectPreserveQuery to="/project/peer-contribution" /> },
              { path: 'project/final-submission', element: <RedirectPreserveQuery to="/project/final-handover" /> },

              // Guarded execution sub-routes
              {
                element: <ActiveStudentProjectRoute />,
                children: [
                  { path: 'project/milestones/:milestoneId?', element: <MilestoneDetailPage /> },
                  { path: 'project/tasks', element: <TaskBoardPage /> },
                  { path: 'project/tasks/:taskId', element: <TaskDetailPage /> },
                  { path: 'project/gantt', element: <GanttPage /> },
                  { path: 'project/reports', element: <ProgressReportsPage /> },
                  { path: 'project/reports/new', element: <ProgressReportDetailPage create /> },
                  { path: 'project/reports/:reportId', element: <ProgressReportDetailPage /> },
                  { path: 'project/meetings', element: <MeetingsPage /> },
                  { path: 'project/meetings/new', element: <CreateMeetingPage /> },
                  { path: 'project/meetings/:meetingId/video', element: <MeetingVideoRoomPage /> },
                  { path: 'project/meetings/:meetingId', element: <MeetingDetailPage /> },
                  { path: 'project/deliverables', element: <DeliverablesPage /> },
                  { path: 'project/files', element: <ProjectFilesPage /> },
                  { path: 'project/evidence', element: <RedirectPreserveQuery to="/project/files?tab=evidence" /> },
                  { path: 'project/contributions', element: <ProjectContributionsPage /> },
                  ...(env.aiAdvisoryEnabled || env.aiProgressRiskEnabled
                    ? [{ path: 'project/ai', element: <ProjectAiPage /> }]
                    : []),
                ],
              },
              { path: 'project/templates', element: <DepartmentDocumentsPage /> },
              ...(env.workingAgreementEnabled ? [{ path: 'project/agreement', element: <ProjectWorkingAgreementPage /> }] : []),
              { path: 'projects/lifecycle', element: <ProjectLifecyclePage /> },
              { path: 'team', element: <TeamManagementPage /> },
              { path: 'team/create', element: <TeamManagementPage /> },
              { path: 'project/periods', element: <ProjectPeriodCatalogPage /> },
              { path: 'topics', element: <TopicCataloguePage /> },
              { path: 'project/source', element: <RegistrationSourcePage /> },
              { path: 'project/register', element: <ProjectRegistrationFormPage /> },
              { path: 'project/edit', element: <ProjectRegistrationFormPage /> },
              { path: 'project/status', element: <ProjectReviewStatusPage /> },
              { path: 'project/supervisor', element: <SupervisorSelectionPage /> },
              { path: 'project/archive-view', element: <ProjectArchiveViewPage /> },
            ],
          },

          // LECTURER — Original pages preserved + V5.2 Availability page (410 routes removed)
          {
            element: <RoleRoute allowed={['lecturer']} />,
            children: [
              { path: 'lecturer/inbox', element: <SupervisorDashboardPage /> },
              { path: 'lecturer/projects', element: <LecturerWorkspacePage /> },
              { path: 'lecturer/availability', element: <LecturerAvailabilityPage /> },

              // Soft redirects from legacy lecturer URLs (preserving query & hash)
              { path: 'supervisor/dashboard', element: <RedirectPreserveQuery to="/lecturer/inbox" /> },
              { path: 'supervisor/workspace', element: <RedirectPreserveQuery to="/lecturer/projects" /> },
              { path: 'mentor/workspace', element: <RedirectPreserveQuery to="/lecturer/projects" defaultParams={{ role: 'mentor' }} /> },
              { path: 'supervisor/profile', element: <RedirectPreserveQuery to="/profile" defaultParams={{ tab: 'lecturer' }} /> },

              // Deep links preserved
              { path: 'lecturer/topics', element: <TopicManagementPage mode="lecturer" /> },
              { path: 'lecturer/topics/:id', element: <TopicManagementPage mode="lecturer" /> },
              {
                element: <SupervisorExecutionRoute />,
                children: [
                  { path: 'supervisor/projects/:projectId/workspace', element: <SupervisorProjectWorkspacePage /> },
                  { path: 'supervisor/projects/:projectId/progress', element: <RedirectParamPreserveQuery buildTo={({ projectId }) => projectId ? `/supervisor/projects/${projectId}/reports` : '/lecturer/projects'} /> },
                  { path: 'supervisor/projects/:projectId/milestones/:milestoneId?', element: <MilestoneDetailPage /> },
                  { path: 'supervisor/projects/:projectId/tasks', element: <TaskBoardPage /> },
                  { path: 'supervisor/projects/:projectId/tasks/:taskId', element: <TaskDetailPage /> },
                  { path: 'supervisor/projects/:projectId/gantt', element: <GanttPage /> },
                  { path: 'supervisor/projects/:projectId/reports', element: <ProgressReportsPage /> },
                  { path: 'supervisor/projects/:projectId/reports/:reportId', element: <ProgressReportDetailPage /> },
                  { path: 'supervisor/projects/:projectId/meetings', element: <MeetingsPage /> },
                  { path: 'supervisor/projects/:projectId/meetings/new', element: <CreateMeetingPage /> },
                  { path: 'supervisor/projects/:projectId/meetings/:meetingId/video', element: <MeetingVideoRoomPage /> },
                  { path: 'supervisor/projects/:projectId/meetings/:meetingId', element: <MeetingDetailPage /> },
                  { path: 'supervisor/projects/:projectId/deliverables', element: <DeliverablesPage /> },
                  { path: 'supervisor/projects/:projectId/files', element: <ProjectFilesPage /> },
                  { path: 'supervisor/projects/:projectId/evidence', element: <RedirectParamPreserveQuery buildTo={p => `/supervisor/projects/${p.projectId}/files?tab=evidence`} /> },
                  { path: 'supervisor/projects/:projectId/rubrics', element: <StudentReferenceRubricsPage /> },
                  { path: 'supervisor/projects/:projectId/contributions', element: <ProjectContributionsPage /> },
                  { path: 'supervisor/projects/:projectId/peer-contribution', element: <ProjectPeerContributionPage /> },
                  { path: 'supervisor/projects/:projectId/final-submission', element: <SupervisorFinalSubmissionPage /> },
                  { path: 'supervisor/projects/:projectId/result', element: <SupervisorProjectResultPage /> },
                  { path: 'supervisor/projects/:projectId/archive-view', element: <ProjectArchiveViewPage /> },
                  { path: 'supervisor/projects/:projectId/review-gates', element: <StudentReviewTimelinePage /> },
                  ...(env.aiAdvisoryEnabled || env.aiProgressRiskEnabled
                    ? [{ path: 'supervisor/projects/:projectId/ai', element: <ProjectAiPage /> }]
                    : []),
                ],
              },
              {
                element: <MentorExecutionRoute />,
                children: [
                  { path: 'mentor/projects/:projectId/majors/:majorId/workspace', element: <MentorProjectWorkspacePage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/tasks', element: <TaskBoardPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/tasks/:taskId', element: <TaskDetailPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/milestones/:milestoneId?', element: <MilestoneDetailPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/gantt', element: <GanttPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/deliverables', element: <DeliverablesPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/files', element: <ProjectFilesPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/rubrics', element: <StudentReferenceRubricsPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/contributions', element: <ProjectContributionsPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/peer-contribution', element: <ProjectPeerContributionPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/reports', element: <ProgressReportsPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/reports/:reportId', element: <ProgressReportDetailPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/meetings', element: <MeetingsPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/meetings/:meetingId/video', element: <MeetingVideoRoomPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/meetings/:meetingId', element: <MeetingDetailPage /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/evidence', element: <RedirectParamPreserveQuery buildTo={p => `/mentor/projects/${p.projectId}/majors/${p.majorId}/files?tab=evidence`} /> },
                  { path: 'mentor/projects/:projectId/majors/:majorId/review-gates', element: <StudentReviewTimelinePage /> },
                  {
                    path: 'mentor/projects/:projectId/majors/:majorId/final-submission',
                    element: (
                      <FinalSubmissionViewerPage
                        backTo="/lecturer/projects?role=mentor"
                        backLabel="Đồ án phụ trách"
                        scopeNotice="Bạn đang kiểm tra hồ sơ bàn giao thuộc chuyên ngành phụ trách (Chung và Chuyên ngành)."
                        mentorReviewActions
                      />
                    ),
                  },
                ],
              },
            ],
          },

          // STAGE REVIEWERS (Lecturer + Department)
          {
            element: <RoleRoute allowed={['lecturer', 'department']} />,
            children: [
              { path: 'lecturer/stage-reviews', element: <AssignedGateReviewPage /> },
              { path: 'review/gate-assignments', element: <RedirectPreserveQuery to="/lecturer/stage-reviews" /> },
              {
                element: <ReviewerMeetingRoute />,
                children: [
                  { path: 'review/projects/:projectId/meetings/:meetingId/video', element: <MeetingVideoRoomPage /> },
                  { path: 'review/projects/:projectId/meetings/:meetingId', element: <MeetingDetailPage /> },
                ],
              },
            ],
          },

          // DEPARTMENT_STAFF — Option A 10-item Balanced Navigation + 6-tab Academic Setup + legacy redirects
          {
            element: <RoleRoute allowed={['department']} />,
            children: [
              {
                element: <DepartmentAcademicScopeRoute />,
                children: [
                  { path: 'department/control-tower', element: <DepartmentWorkspacePage /> },
                  { path: 'department/academic-setup', element: <DepartmentAcademicSetupPage /> },
                  { path: 'department/stage-reviews', element: <DepartmentStageReviewsPage /> },
                  { path: 'department/council-proposals', element: <DepartmentCouncilProposalsPage /> },

                  // Soft redirects preserving query & hash into consolidated tabs
                  { path: 'department/workspace', element: <RedirectPreserveQuery to="/department/control-tower" /> },
                  { path: 'department/portfolio', element: <RedirectPreserveQuery to="/department/control-tower" forceParams={{ tab: 'portfolio' }} /> },
                  { path: 'department/student-operations', element: <RedirectPreserveQuery to="/department/students" forceParams={{ tab: 'operations' }} /> },
                  { path: 'department/student-qualifications', element: <RedirectPreserveQuery to="/department/students" forceParams={{ tab: 'qualifications' }} /> },
                  { path: 'academic/profile-verifications', element: <RedirectPreserveQuery to="/department/students" forceParams={{ tab: 'profiles' }} /> },
                  { path: 'department/pre-semester-setup', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'periods', sub: 'pre-semester' }} /> },
                  { path: 'department/blueprints', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'templates', sub: 'blueprints' }} remapParams={{ tab: 'childTab' }} /> },
                  { path: 'academic/review-gates', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'stages' }} remapParams={{ tab: 'childTab' }} /> },
                  { path: 'academic/rubrics', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'resources', sub: 'rubrics' }} /> },

                  // Direct governance routes preserved
                  { path: 'department/projects/progress-matrix', element: <ReviewGateGovernancePage /> },
                  { path: 'academic/project-periods/:periodId/review-gates', element: <ReviewGateGovernancePage /> },
                ],
              },
              { path: 'academic', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'structure' }} /> },
              { path: 'academic/governance', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'periods', sub: 'governance' }} /> },
              { path: 'academic/project-periods/:periodId/policy', element: <PeriodPolicyManagementPage /> },
              ...(env.academicAiAssistantEnabled ? [{ path: 'academic/knowledge', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'resources', sub: 'knowledge' }} /> }] : []),
              { path: 'academic/project-periods/:periodId/room-planner', element: <RoomPlannerPage /> },
              {
                element: <DepartmentAcademicScopeRoute />,
                children: [
                  {
                    element: <DepartmentProjectLayout />,
                    children: [
                      { path: 'department/projects/archived', element: <ArchivedProjectsPage /> },
                      { path: 'department/projects/review', element: <ProjectReviewPage /> },
                      { path: 'department/projects/review/:id', element: <ProjectReviewPage /> },
                      { path: 'department/projects/:projectId/result', element: <ResultPublicationPage /> },
                      { path: 'department/projects/:projectId/governance', element: <ProjectGovernancePage /> },
                      { path: 'department/projects/:projectId/final-requirements', element: <FinalRequirementsPage /> },
                      {
                        path: 'department/projects/:projectId/final-submission',
                        element: (
                          <FinalSubmissionViewerPage
                            backTo="/department/control-tower?tab=portfolio"
                            backLabel="Danh mục đồ án"
                            departmentLeadActions
                          />
                        ),
                      },
                      { path: 'department/projects/:projectId/review-gates', element: <StudentReviewTimelinePage /> },
                      { path: 'department/projects/:projectId/files', element: <ProjectFilesPage /> },
                      { path: 'department/projects/:projectId/contributions', element: <ProjectContributionsPage /> },
                      { path: 'department/projects/:projectId/peer-contribution', element: <ProjectPeerContributionPage /> },
                      ...(env.aiAdvisoryEnabled || env.aiProgressRiskEnabled
                        ? [{ path: 'department/projects/:projectId/risk', element: <DepartmentProjectRiskPage /> }]
                        : []),
                      { path: 'department/projects/:projectId/archive-view', element: <ProjectArchiveViewPage /> },
                      { path: 'department/supervisors', element: <SupervisorMonitoringPage /> },
                      { path: 'department/supervisors/:id', element: <SupervisorMonitoringPage /> },
                      { path: 'department/students', element: <DepartmentStudentsPage /> },
                      { path: 'department/students/:userId', element: <DepartmentStudentDetailPage /> },
                      { path: 'department/topics', element: <TopicManagementPage /> },
                      { path: 'department/topics/:id', element: <TopicManagementPage /> },
                      { path: 'department/documents', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'resources', sub: 'documents' }} /> },
                      { path: 'department/milestone-templates', element: <RedirectPreserveQuery to="/department/academic-setup" forceParams={{ tab: 'templates', sub: 'milestones' }} /> },
                    ],
                  },
                ],
              },
            ],
          },

          // ADMIN — Platform administration routes + soft redirects
          {
            element: <RoleRoute allowed={['admin']} />,
            children: [
              { path: 'admin/users', element: <AdminWorkspacePage /> },
              { path: 'admin/organization', element: <AcademicStructurePage platformAdminOnly /> },
              { path: 'admin/semesters', element: <AcademicGovernancePage platformAdminOnly /> },
              { path: 'admin/audit-security', element: <AdminRbacPage /> },

              // Soft redirects from legacy admin URLs
              { path: 'admin/access', element: <RedirectPreserveQuery to="/admin/users" /> },
              { path: 'admin/access/rbac', element: <RedirectPreserveQuery to="/admin/audit-security" /> },
              { path: 'admin/portfolio', element: <RedirectPreserveQuery to="/admin/users" /> },
              { path: 'admin/projects/*', element: <RedirectPreserveQuery to="/admin/users" /> },

              { path: 'admin/access/users/:userId', element: <AdminUserDetailPage /> },
            ],
          },
          {
            element: <RoleRoute allowed={['admin', 'department']} />,
            children: [{ path: 'admin/ai-telemetry', element: <AiTelemetryDashboardPage /> }],
          },

          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])

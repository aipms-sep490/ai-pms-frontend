const rawBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim()
const apiBaseUrl = rawBaseUrl || '/api/v1'

const rawDataMode = import.meta.env.VITE_DATA_MODE?.trim().toLowerCase()
const dataMode: 'api' | 'mock' = rawDataMode === 'mock' ? 'mock' : 'api'
const rawUiTheme = import.meta.env.VITE_UI_THEME?.trim().toLowerCase()
const uiTheme: 'fams' | 'cobalt' = rawUiTheme === 'cobalt' ? 'cobalt' : 'fams'
const aiAdvisoryEnabled = import.meta.env.VITE_ENABLE_AI_ADVISORY?.trim().toLowerCase() === 'true'
/**
 * Deployment/presentation rollout only. It never grants a meeting or media permission;
 * Video capabilities must come from the future video-session endpoint.
 */
const videoMeetingEnabled = import.meta.env.VITE_ENABLE_VIDEO_MEETING?.trim().toLowerCase() === 'true'
/** Checkpoint / Review Gate (G1–G3) rollout. Enable only after the matching
 * backend endpoints (BE-12) are deployed; the screen reads gate status only. */
const gatesEnabled = import.meta.env.VITE_ENABLE_GATES?.trim().toLowerCase() === 'true'
/** Working Agreement (BE-16) rollout. Post-MVP by default; enable only after the
 * matching backend endpoints ship. The screen reads the agreement and records
 * per-member acceptance. */
const workingAgreementEnabled = import.meta.env.VITE_ENABLE_WORKING_AGREEMENT?.trim().toLowerCase() === 'true'
/** Unified project capabilities map (BE-10). Off until the FE finishes migrating
 * off the per-resource action endpoints; the legacy endpoints stay in the meantime. */
const unifiedCapabilitiesEnabled = import.meta.env.VITE_ENABLE_UNIFIED_CAPABILITIES?.trim().toLowerCase() === 'true'
/** Task filter by major / discipline role (BE-07). Off until the backend accepts
 * `majorId` + `disciplineRole`; only meaningful for interdisciplinary projects. */
const taskMajorFilterEnabled = import.meta.env.VITE_ENABLE_TASK_MAJOR_FILTER?.trim().toLowerCase() === 'true'
/** Saved AI analysis run history (BE-15). Enable only after the `/ai/runs`
 * endpoints ship; the panel is read-only. */
const aiRunHistoryEnabled = import.meta.env.VITE_ENABLE_AI_RUN_HISTORY?.trim().toLowerCase() === 'true'
const academicAiAssistantEnabled = import.meta.env.VITE_ENABLE_AI_ACADEMIC_ASSISTANT?.trim().toLowerCase() === 'true'
const aiDeliverableReviewEnabled = import.meta.env.VITE_ENABLE_AI_DELIVERABLE_REVIEW?.trim().toLowerCase() === 'true'
const aiProgressRiskEnabled = import.meta.env.VITE_ENABLE_AI_PROGRESS_RISK?.trim().toLowerCase() === 'true'
/** Supervisor recommendation ranking (BE-18, P2). Advisory only; never creates a
 * request or assignment. Enable only after the recommendation endpoints ship. */
const supervisorRecommendationEnabled = import.meta.env.VITE_ENABLE_SUPERVISOR_RECOMMENDATION?.trim().toLowerCase() === 'true'
/** Defense schedule / committee screen (BE-14). Enable only after the
 * defense-session endpoints ship; the screen is read-only for students. */
const defenseScheduleEnabled = import.meta.env.VITE_ENABLE_DEFENSE?.trim().toLowerCase() === 'true'
/** Room planning requires the separately deployed room catalog and Gate 3 / Defense
 * scheduling APIs. Keep off until those endpoints and DB migrations ship. */
const roomPlannerEnabled = import.meta.env.VITE_ENABLE_ROOM_PLANNER?.trim().toLowerCase() === 'true'
/** COLD report templates/checklist/draft/upload/submit (BE-N01). Shared by the
 * student submission screen and this department template-management screen.
 * Enable only after the cold-submissions endpoints ship. */
const coldReportEnabled = import.meta.env.VITE_ENABLE_COLD_REPORT?.trim().toLowerCase() === 'true'
/** Weekly individual demo assessment (BE-N04). Primary-supervisor-only; isDemo/
 * affectsOfficialResult are always true/false server-side, never computed by FE.
 * Enable only after the weekly-assessments endpoints ship. */
const weeklyAssessmentEnabled = import.meta.env.VITE_ENABLE_WEEKLY_ASSESSMENT?.trim().toLowerCase() === 'true'
/** Peer evaluation (BE-19b). Evidence only, never a score. Enable after endpoints ship. */
const peerEvaluationEnabled = import.meta.env.VITE_ENABLE_PEER_EVAL?.trim().toLowerCase() === 'true'
/** Result correction / appeal requests (BE-19b). A correction creates a new result
 * version. Enable after the correction endpoints ship. */
const resultCorrectionEnabled = import.meta.env.VITE_ENABLE_RESULT_CORRECTION?.trim().toLowerCase() === 'true'
/** Lead Department publishes cross-department results (BE-03). When on, the Admin
 * route no longer offers the publish CTA. Enable only after BE-03 merges; until
 * then Admin keeps publishing per the current backend. */
const leadDepartmentPublishEnabled = import.meta.env.VITE_ENABLE_LEAD_PUBLISH?.trim().toLowerCase() === 'true'
/** RBAC matrix editing (BE-11). MVP keeps the Admin permission matrix READ-ONLY;
 * turn this on only once editing the system matrix is designed and seeded. */
const rbacWriteEnabled = import.meta.env.VITE_ENABLE_RBAC_WRITE?.trim().toLowerCase() === 'true'
/** Meeting series/recurrence, RSVP and notes-lock (BE-06/N06/N07). Enable only
 * after the /meeting-series and /meetings/{id}/collaboration endpoints ship. */
const meetingCollaborationEnabled = import.meta.env.VITE_ENABLE_MEETING_COLLABORATION?.trim().toLowerCase() === 'true'
/** High-risk advisory AI panels (Rubric Copilot, Score Calibration, Appeal Assist, Contribution Fairness). */
const highRiskAiEnabled = import.meta.env.VITE_ENABLE_HIGH_RISK_AI?.trim().toLowerCase() === 'true'
/** AI Suite features (Defense Mock, Pre-flight Checker, Department Brief, etc.). */
const aiSuiteEnabled = import.meta.env.VITE_ENABLE_AI_SUITE?.trim().toLowerCase() === 'true'
/** In-thread Chat AI assistant ("Hỏi AI" / Summarize / Assist). */
const chatAiEnabled = import.meta.env.VITE_ENABLE_CHAT_AI?.trim().toLowerCase() === 'true'
/** Meeting Video AI Copilot (Live transcript, summary, coach). */
const meetingAiEnabled = import.meta.env.VITE_ENABLE_MEETING_AI?.trim().toLowerCase() === 'true'
/** Optional FPT University Da Nang Interactive 3D Campus Map module (non-blocking, enabled by default). */
const campusMapEnabled = import.meta.env.VITE_ENABLE_CAMPUS_3D_MAP?.trim().toLowerCase() !== 'false'

export const env = {
  apiBaseUrl: apiBaseUrl.replace(/\/$/, ''),
  dataMode,
  uiTheme,
  isMockMode: dataMode === 'mock',
  /** Proposed UX sandbox only; never expose fixture mutations in API mode. */
  workflowPreviewEnabled: dataMode === 'mock' && import.meta.env.VITE_ENABLE_WORKFLOW_PREVIEW?.trim().toLowerCase() === 'true',
  /** AI is an opt-in advisory capability and must never be required for core PMS work. */
  aiAdvisoryEnabled,
  highRiskAiEnabled,
  aiSuiteEnabled,
  chatAiEnabled,
  meetingAiEnabled,
  videoMeetingEnabled,
  gatesEnabled,
  workingAgreementEnabled,
  unifiedCapabilitiesEnabled,
  taskMajorFilterEnabled,
  aiRunHistoryEnabled,
  academicAiAssistantEnabled,
  aiDeliverableReviewEnabled,
  aiProgressRiskEnabled,
  supervisorRecommendationEnabled,
  defenseScheduleEnabled,
  roomPlannerEnabled,
  coldReportEnabled,
  weeklyAssessmentEnabled,
  peerEvaluationEnabled,
  resultCorrectionEnabled,
  leadDepartmentPublishEnabled,
  rbacWriteEnabled,
  chatEnabled: import.meta.env.VITE_ENABLE_CHAT?.trim().toLowerCase() === 'true',
  /** Gates chat file/image upload and reactions until the backend contract ships; default off. */
  chatAttachmentsEnabled: import.meta.env.VITE_ENABLE_CHAT_ATTACHMENTS?.trim().toLowerCase() === 'true',
  /** Gates Jira-style sprint/backlog/story-point/label UI until the backend sprint contract ships; default off. */
  jiraSprintEnabled: import.meta.env.VITE_ENABLE_JIRA_SPRINT?.trim().toLowerCase() === 'true',
  meetingCollaborationEnabled,
  campusMapEnabled,
} as const

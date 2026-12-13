const rawBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim()
const apiBaseUrl = rawBaseUrl || '/api/v1'

const rawDataMode = import.meta.env.VITE_DATA_MODE?.trim().toLowerCase()
const dataMode: 'api' | 'mock' = rawDataMode === 'mock' ? 'mock' : 'api'
const rawUiTheme = import.meta.env.VITE_UI_THEME?.trim().toLowerCase()
const uiTheme: 'fams' | 'cobalt' = rawUiTheme === 'cobalt' ? 'cobalt' : 'fams'

const flagDefaultOn = (value: string | undefined) => value?.trim().toLowerCase() !== 'false'
const flagDefaultOff = (value: string | undefined) => value?.trim().toLowerCase() === 'true'

// V5.2 active capabilities (enabled by default unless explicitly set to 'false')
const peerEvaluationEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_PEER_EVAL)
const aiAdvisoryEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_ADVISORY)
const aiProgressRiskEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_PROGRESS_RISK)
const aiRunHistoryEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_RUN_HISTORY)
const aiDeliverableReviewEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_DELIVERABLE_REVIEW)
const academicAiAssistantEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_ACADEMIC_ASSISTANT)
const aiSuiteEnabled = flagDefaultOn(import.meta.env.VITE_ENABLE_AI_SUITE)

// Operational collaboration flags
const videoMeetingEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_VIDEO_MEETING)
const workingAgreementEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_WORKING_AGREEMENT)
const unifiedCapabilitiesEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_UNIFIED_CAPABILITIES)
const taskMajorFilterEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_TASK_MAJOR_FILTER)
const supervisorRecommendationEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_SUPERVISOR_RECOMMENDATION)
const defenseScheduleEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_DEFENSE)
const roomPlannerEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_ROOM_PLANNER)
const leadDepartmentPublishEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_LEAD_PUBLISH)
const rbacWriteEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_RBAC_WRITE)
const meetingCollaborationEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_MEETING_COLLABORATION)
const chatAiEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_CHAT_AI)
const meetingAiEnabled = flagDefaultOff(import.meta.env.VITE_ENABLE_MEETING_AI)

// V4 legacy capabilities disabled in V5.2 (BE endpoints return 410 Gone)
const gatesEnabled = false
const highRiskAiEnabled = false
const coldReportEnabled = false
const weeklyAssessmentEnabled = false
const resultCorrectionEnabled = false
const campusMapEnabled = false

export const env = {
  apiBaseUrl: apiBaseUrl.replace(/\/$/, ''),
  dataMode,
  uiTheme,
  isMockMode: dataMode === 'mock',
  workflowPreviewEnabled: false,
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
  chatEnabled: flagDefaultOff(import.meta.env.VITE_ENABLE_CHAT),
  chatAttachmentsEnabled: flagDefaultOff(import.meta.env.VITE_ENABLE_CHAT_ATTACHMENTS),
  jiraSprintEnabled: flagDefaultOff(import.meta.env.VITE_ENABLE_JIRA_SPRINT),
  meetingCollaborationEnabled,
  campusMapEnabled,
} as const

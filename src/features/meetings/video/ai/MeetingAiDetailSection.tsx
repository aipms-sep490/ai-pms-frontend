import { useContext, useEffect, useState } from 'react'
import { env } from '../../../../app/config/env'
import * as meetingsApi from '../../../../services/api/meetings.api'
import * as governanceApi from '../../../projects/api/project-governance-api'
import * as milestonesApi from '../../../../services/api/milestones.api'
import * as tasksApi from '../../../../services/api/tasks.api'
import { ExecutionAccessContext } from '../../../execution/context/ExecutionAccessContext'
import type { MilestoneDto } from '../../../../types/backend'
import type { MeetingDetail } from '../../meeting-types'
import type { MeetingAiActionItem } from './meeting-video-ai.types'
import { MeetingAiCopilotPanel } from './MeetingAiCopilotPanel'
import './meeting-video-ai.css'

export function MeetingAiDetailSection({
  meeting,
  canManage,
  isSupervisor,
  currentUserId,
  teamMemberUserIds,
  onApplyMinutesToNotes,
  onApplySupervisorFeedback,
  onMeetingChanged,
}: {
  meeting: MeetingDetail
  canManage: boolean
  isSupervisor: boolean
  currentUserId: number | null
  teamMemberUserIds: number[]
  onApplyMinutesToNotes?: (minutes: string) => void
  onApplySupervisorFeedback?: (draft: string) => void
  onMeetingChanged: () => void
}) {
  const access = useContext(ExecutionAccessContext)
  const isInAppVideo = env.videoMeetingEnabled && meeting.videoChannel === 'IN_APP_VIDEO'
  const showFeature = env.meetingAiEnabled

  const [expanded, setExpanded] = useState(isInAppVideo)
  const [milestones, setMilestones] = useState<MilestoneDto[]>([])

  useEffect(() => {
    if (!showFeature || !expanded || !canManage) return
    const controller = new AbortController()
    milestonesApi
      .getProjectMilestones(meeting.projectId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setMilestones(list)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [showFeature, expanded, canManage, meeting.projectId])

  if (!showFeature) return null

  async function handleApplyDecision(content: string) {
    if (!meeting.concurrencyToken) throw new Error('Thiếu token phiên bản cuộc họp. Hãy tải lại trang.')
    await meetingsApi.createMeetingDecision(meeting.id, content, meeting.concurrencyToken)
    onMeetingChanged()
  }

  async function handleCreateActionItem(item: MeetingAiActionItem, milestoneId: number | null) {
    if (!meeting.concurrencyToken) throw new Error('Thiếu token phiên bản cuộc họp. Hãy tải lại trang.')
    const dueAt =
      item.dueAt && new Date(item.dueAt).getTime() > Date.now()
        ? item.dueAt
        : null

    let description = item.description?.trim() || ''
    let createdTaskId: number | null = null
    const safeTitle = item.title.trim().slice(0, 255)
    if (milestoneId && canManage) {
      const meetingRef = `Nguồn: Trợ lý AI Cuộc họp #${meeting.id}: ${meeting.title}`
      const taskDesc = description ? `${description}\n\n${meetingRef}` : meetingRef
      const assignees =
        item.assigneeUserId && teamMemberUserIds.includes(item.assigneeUserId)
          ? [item.assigneeUserId]
          : []
      const projectMajors = access?.project?.majors ?? []
      const isInterdisciplinary =
        access?.project?.academicScope?.projectMode === 'INTERDISCIPLINARY' || projectMajors.length > 1
      const assigneeMajorId = item.assigneeUserId
        ? access?.team?.members?.find(m => m.userId === item.assigneeUserId)?.majorId
        : null
      const primaryMajorId = assigneeMajorId ?? projectMajors[0]?.majorId ?? 0
      const createdTask = await tasksApi.createTask({
        milestoneId,
        title: safeTitle,
        description: taskDesc,
        priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(item.priority)
          ? item.priority
          : 'MEDIUM',
        dueAt,
        assigneeUserIds: assignees,
        ...(isInterdisciplinary && primaryMajorId > 0
          ? { disciplines: [{ majorId: primaryMajorId, role: 'PRIMARY' as const }] }
          : {}),
      })
      createdTaskId = createdTask.id
    }

    await governanceApi.createProjectActionItem(meeting.projectId, {
      sourceType: 'MEETING',
      meetingId: meeting.id,
      title: safeTitle,
      description: description || null,
      ownerId: item.assigneeUserId ?? null,
      taskId: createdTaskId,
      milestoneId: milestoneId ?? null,
      dueAt,
    })
    onMeetingChanged()
  }

  return (
    <section
      className="mtg-panel mtg-padded mtg-ai-detail-section"
      aria-labelledby="meeting-ai-detail-title"
    >
      <div className="mtg-section-heading">
        <div>
          <p className="mtg-eyebrow">TRỢ LÝ AI CUỘC HỌP</p>
          <h2 id="meeting-ai-detail-title">Bản ghi lời nói, Tóm tắt & Phân tích AI</h2>
        </div>
        <button
          type="button"
          className="mtg-button mtg-button--secondary"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Thu gọn bảng AI' : 'Mở Trợ lý AI cuộc họp'}
        </button>
      </div>

      {!expanded ? (
        <p className="mtg-help">
          Xem lại toàn bộ nội dung người nói trong phòng họp video, tạo biên bản AI, trích xuất đầu việc/kết luận, hỏi đáp trực tiếp và đối chiếu với tiến độ Task đồ án.
        </p>
      ) : (
        <MeetingAiCopilotPanel
          meeting={meeting}
          variant="detail"
          canManage={canManage}
          isSupervisor={isSupervisor}
          currentUserId={currentUserId}
          milestones={milestones.map((m) => ({ id: m.id, title: m.title }))}
          onApplyMinutesToNotes={onApplyMinutesToNotes}
          onApplyDecision={handleApplyDecision}
          onCreateActionItem={handleCreateActionItem}
          onApplySupervisorFeedback={onApplySupervisorFeedback}
        />
      )}
    </section>
  )
}

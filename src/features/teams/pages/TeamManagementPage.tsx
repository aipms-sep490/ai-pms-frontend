import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TeamRosterTable } from '../components/TeamRosterTable'
import { TeamInvitationsPanel } from '../components/TeamInvitationsPanel'
import { CreateTeamModal } from '../components/CreateTeamModal'
import { TransferLeaderModal } from '../components/TransferLeaderModal'
import { AcademicScopePanel } from '../components/AcademicScopePanel'
import { StructuredResponsibilitiesPanel } from '../components/StructuredResponsibilitiesPanel'
import { UpdateTeamModal } from '../components/UpdateTeamModal'
import { TeamEligibilitySummary } from '../components/TeamEligibilitySummary'
import { useTeamManagement } from '../hooks/useTeamManagement'
import { StudentQualificationCard } from '../../qualifications/components/StudentQualificationCard'
import { Modal } from '../../../components/ui/Modal'
import { PageLoading } from '../../../components/ui/PageLoading'
import { useEmbeddedWorkspace } from '../../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import { WorkspaceTabs } from '../../../components/ui'
import { StudentProfileTeamDirectTabs } from '../../projects/components/StudentProfileTeamDirectTabs'
import { services } from '../../../services/service-gateway'
import { EligibilityHistoryPanel } from '../components/EligibilityHistoryPanel'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { getActionReasons } from '../../../types/backend'
import { TeamSkillGapPanel } from '../../ai-suite/TeamAgreementAiPanels'

function describeCreateTeamBlockedReason(reasons: readonly string[]): string {
  const normalized = reasons.map((r) => r.trim().toUpperCase())
  if (normalized.some((r) => r === 'REGISTRATION_WINDOW_CLOSED' || r === 'REGISTRATION_WINDOW_UNAVAILABLE' || r === 'NO_ACTIVE_PERIOD')) {
    return 'Đợt đăng ký nhóm hiện chưa mở hoặc đã khóa. Liên hệ Khoa / Bộ môn nếu cần hỗ trợ ghép nhóm ngoại lệ.'
  }
  if (normalized.some((r) => r === 'QUALIFICATION_REQUIRED' || r === 'QUALIFICATION_NOT_VERIFIED' || r === 'QUALIFICATION_EXPIRED')) {
    return 'Hồ sơ đủ điều kiện làm đồ án của bạn chưa được xác minh hoặc đã hết hạn.'
  }
  if (normalized.includes('ACADEMIC_PROFILE_NOT_VERIFIED')) {
    return 'Hồ sơ học vụ của bạn chưa được xác minh nên chưa thể tạo nhóm.'
  }
  if (normalized.includes('STUDENT_ALREADY_IN_TEAM')) {
    return 'Bạn đã thuộc một nhóm đang hoạt động trong học kỳ này.'
  }
  return 'Hiện chưa thể tạo nhóm mới theo điều kiện học vụ hiện tại. Vui lòng kiểm tra hồ sơ hoặc liên hệ Khoa / Bộ môn.'
}

export function TeamManagementPage() {
  const isEmbedded = useEmbeddedWorkspace()
  const navigate = useNavigate()
  const management = useTeamManagement()
  const {
    team, project, profile, semester, period, workflowContext, isLoading: contextLoading,
    currentUserId, isLeader: hookIsLeader, rosterLocked, permissions, sentInvitations, sentInvitationError, receivedInvitations,
    candidates, leaderChangeRequests, requiresMentorApproval, activeMentor,
    candidateSearch, candidateMajorId, candidateError, isRefreshing, isLoadingCandidates,
    setCandidateSearch, setCandidateMajorId, setCandidatePage, retryCandidates, isMutationPending, error, retry,
    createTeam, updateTeam, inviteMember, cancelInvitation, acceptInvitation, rejectInvitation,
    removeMember, transferLeader, leaveTeam, disbandTeam, cancelLeaderChange,
    refreshEligibility,
  } = management
  const isLeader = Boolean(hookIsLeader ?? team?.members.some(m => m.userId === currentUserId && m.isLeader))
  const hasNonRejectedProject = Boolean(project && project.status !== 'REJECTED')
  const canDisbandTeam = Boolean(
    team
    && isLeader
    && team.members.length === 1
    && !rosterLocked
    && !hasNonRejectedProject
    && team.status !== 'DISBANDED',
  )
  const canTransferLeader = Boolean(
    team
    && isLeader
    && team.members.length > 1
    && team.status !== 'DISBANDED'
    && (hasNonRejectedProject || !rosterLocked)
    && project?.status !== 'COMPLETED'
    && project?.status !== 'ARCHIVED',
  )
  const createTeamBlockedMessage = describeCreateTeamBlockedReason(
    getActionReasons(management.teamActions?.actions ?? workflowContext?.actions ?? [], 'create_team'),
  )
  const isN1ClosedReadOnly = Boolean(
    team
    && team.status === 'FORMING'
    && team.eligibility.reasons.includes('REGISTRATION_WINDOW_UNAVAILABLE'),
  )
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const organizationId = workflowContext?.academic.organization?.id ?? team?.members.find(member => member.organizationId)?.organizationId
  const [majorNames, setMajorNames] = useState<Record<number, string>>({})
  const [academicMajors, setAcademicMajors] = useState<Array<{ id: number; name: string; departmentId?: number | null }>>([])
  useEffect(() => {
    let current = true
    setMajorNames({})
    if (organizationId) services.academic.getMajors(organizationId).then(majors => { if (current) { setAcademicMajors(majors); setMajorNames(Object.fromEntries(majors.map(major => [major.id, major.name]))) } }).catch(() => {})
    return () => { current = false }
  }, [organizationId])

  // Modals & Tabs
  const requestedSection = new URLSearchParams(window.location.search).get('section')
  const [activeTab, setActiveTab] = useState<'roster' | 'invitations' | 'eligibility' | 'ai'>(
    requestedSection === 'eligibility' ? 'eligibility' : 'roster',
  )
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false)
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [isLeaveConfirmOpen, setIsLeaveConfirmOpen] = useState(false)
  const [isDisbandConfirmOpen, setIsDisbandConfirmOpen] = useState(false)

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type })
    setTimeout(() => setToastMessage(null), 4000)
  }

  const majorCapacity = team?.academicScope?.requirements.reduce((sum, requirement) => sum + requirement.maxMembers, 0)
  const maxTeamSize = period?.maxTeamSize
    ? Math.min(period.maxTeamSize, majorCapacity || period.maxTeamSize)
    : null

  // Keep major filter chips available for every scope major even after reaching minMembers
  // so leaders can continue filtering candidates by discipline up to maxMembers.
  const unfilledMajors = team?.academicScope?.projectMode === 'INTERDISCIPLINARY'
    ? team.academicScope.requirements.map((requirement) => ({
        majorId: requirement.majorId,
        majorName: majorNames[requirement.majorId],
        remaining: Math.max(0, requirement.minMembers - team.members.filter((member) => member.majorId === requirement.majorId).length),
      }))
    : []

  // Actions
  const handleCreateTeam = async (data: Parameters<typeof createTeam>[0]) => {
    await createTeam(data)
    showToast('Tạo nhóm đồ án thành công!')
  }

  const handleUpdateTeam = async (data: { name: string; description?: string }) => {
    await updateTeam(data)
    showToast('Đã cập nhật thông tin nhóm.')
  }

  const handleRefreshEligibility = async () => {
    await refreshEligibility()
    showToast('Đã cập nhật điều kiện đăng ký của nhóm.')
  }

  const handleSendInvitation = async (invitedUserId: number, message?: string) => {
    await inviteMember(invitedUserId, message)
    showToast('Đã gửi lời mời thành công!')
  }

  const handleCancelInvitation = async (invitationId: number) => {
    await cancelInvitation(invitationId)
    showToast('Đã hủy lời mời.')
  }

  const handleAcceptInvitation = async (invitationId: number) => {
    await acceptInvitation(invitationId)
    showToast('Gia nhập nhóm thành công!')
  }

  const handleRejectInvitation = async (invitationId: number) => {
    await rejectInvitation(invitationId)
    showToast('Đã từ chối lời mời.')
  }

  const handleRemoveMember = async (userId: number) => {
    await removeMember(userId)
    showToast('Đã xóa thành viên khỏi nhóm.')
  }

  const handleTransferLeader = async (newLeaderUserId: number, message?: string) => {
    await transferLeader(newLeaderUserId, message)
    showToast(
      requiresMentorApproval
        ? 'Đã gửi yêu cầu đổi trưởng nhóm tới giảng viên hướng dẫn. Trưởng nhóm hiện tại vẫn giữ quyền cho đến khi yêu cầu được chấp thuận.'
        : 'Đã bàn giao quyền Trưởng nhóm thành công!',
    )
  }

  const handleLeaveTeam = async () => {
    try {
      await leaveTeam()
      setIsLeaveConfirmOpen(false)
      showToast('Bạn đã rời khỏi nhóm.')
    } catch (err) {
      showToast(humanizeHttpError(err, 'Rời nhóm thất bại.'), 'error')
    }
  }

  const handleDisbandTeam = async () => {
    if (!disbandTeam) return
    try {
      await disbandTeam()
      setIsDisbandConfirmOpen(false)
      showToast('Đã giải tán nhóm thành công.')
    } catch (err) {
      showToast(humanizeHttpError(err, 'Giải tán nhóm thất bại.'), 'error')
    }
  }

  const handleCancelLeaderChange = async (requestId: number) => {
    if (!cancelLeaderChange) return
    try {
      await cancelLeaderChange(requestId)
      showToast('Đã hủy yêu cầu đổi Trưởng nhóm.')
    } catch (err) {
      showToast(humanizeHttpError(err, 'Không thể hủy yêu cầu đổi Trưởng nhóm.'), 'error')
    }
  }

  if (contextLoading) {
    return <PageLoading />
  }

  const showInvitationsTab = !rosterLocked || sentInvitations.length > 0 || receivedInvitations.length > 0
  const pendingInviteCount = sentInvitations.filter(i => i.status === 'PENDING').length + receivedInvitations.filter(i => i.status === 'PENDING').length
  const effectiveTab = activeTab === 'invitations' && !showInvitationsTab ? 'roster' : activeTab

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      {!team && permissions.canCreateTeam && (
        <button
          type="button"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-primary transition-colors hover:bg-primary-hover"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add_circle</span>
          <span>Thành lập Nhóm Mới</span>
        </button>
      )}
      {team && permissions.canEditTeam && (
        <IconActionButton
          icon="edit"
          label="Chỉnh sửa nhóm"
          tone="primary"
          bordered
          onClick={() => setIsUpdateModalOpen(true)}
        />
      )}
      {team && canDisbandTeam && (
        <button
          type="button"
          onClick={() => setIsDisbandConfirmOpen(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-status-error-border bg-card px-3.5 py-2 text-xs font-semibold text-status-error-text transition-colors hover:bg-status-error-bg"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">delete_forever</span>
          <span>Giải tán nhóm</span>
        </button>
      )}
      {team && permissions.canLeave && (
        <button
          type="button"
          onClick={() => setIsLeaveConfirmOpen(true)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:border-status-error-border hover:bg-status-error-bg hover:text-status-error-text"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">logout</span>
          <span>Rời nhóm</span>
        </button>
      )}
    </div>
  )

  return (
    <div className={`${isEmbedded ? 'space-y-5' : 'workspace-page workspace-flat workspace-page--wide space-y-5'}`}>
      {!isEmbedded ? (
        <>
          <header className="ui-canvas-header">
            <div className="ui-canvas-header__left">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="ui-canvas-header__title">Thành viên nhóm</h1>
                {profile?.studentCode && <span className="ui-code-pill">{profile.studentCode}</span>}
              </div>
              <p className="text-sm text-ink-muted">
                Sinh viên: {profile?.fullName ?? 'Sinh viên'}{profile?.studentCode ? ` (${profile.studentCode})` : ''}
                {semester?.name ? ` · Học kỳ: ${semester.name}` : ''}
              </p>
            </div>
            <div className="ui-canvas-header__actions">{headerActions}</div>
          </header>
          <StudentProfileTeamDirectTabs />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {headerActions}
        </div>
      )}
      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role={toastMessage.type === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[min(92vw,480px)] px-4 py-3 rounded-lg border shadow-lg flex items-center gap-2.5 text-xs font-semibold ${
            toastMessage.type === 'success'
              ? 'bg-primary text-white border-primary-hover'
              : 'bg-status-error-text text-white border-status-error-text'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">
            {toastMessage.type === 'success' ? 'check_circle' : 'error'}
          </span>
          {toastMessage.text}
        </div>
      )}

      {error && (
        <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
          error.kind === 'conflict' ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text' : 'border-status-error-border bg-status-error-bg text-status-error-text'
        }`}>
          <p>{error.message}</p>
          {error.kind !== 'authentication' && (
            <button type="button" onClick={() => void retry()} disabled={isRefreshing} className="min-h-11 shrink-0 rounded-lg border border-current px-3.5 py-2 font-semibold disabled:opacity-50">
              {isRefreshing ? 'Đang tải lại...' : 'Tải lại'}
            </button>
          )}
        </div>
      )}

      {sentInvitationError && (
        <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">
          Chưa tải được lời mời đã gửi. {sentInvitationError.message}{' '}
          <button type="button" onClick={() => void retry()} disabled={isRefreshing} className="font-semibold underline disabled:opacity-50">Tải lại</button>
        </div>
      )}

      {/* When Student Has NO TEAM */}
      {!team ? (
        <div className="flex flex-col gap-5">
          {workflowContext?.academic?.issues?.includes('ACADEMIC_PROFILE_NOT_VERIFIED') && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-xs text-status-warning-text">
              <div className="space-y-1">
                <p className="font-bold">Hồ sơ học vụ của bạn đang chờ Khoa / Bộ môn xác minh</p>
                <p className="leading-relaxed">
                  Tài khoản mới tạo cần Cán bộ Bộ môn duyệt xác minh hồ sơ học vụ trước khi bạn có thể tạo nhóm mới hoặc nhận lời mời vào nhóm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="min-h-11 shrink-0 rounded-lg border border-current px-3.5 py-2 font-semibold"
              >
                Kiểm tra hồ sơ cá nhân
              </button>
            </div>
          )}
          {!rosterLocked && <StudentQualificationCard key={currentUserId} onSubmitted={management.refreshAll} />}
          <div className="ui-tactile-card flex flex-col items-center gap-4 p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary-subtle text-primary">
              <span className="material-symbols-outlined text-[36px]" aria-hidden="true">group_add</span>
            </div>
            <div className="max-w-md">
              <h3 className="text-lg font-bold text-ink">Bạn chưa tham gia nhóm đồ án nào</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Để đăng ký đề tài đồ án tốt nghiệp, bạn cần thành lập một nhóm mới hoặc chấp nhận lời mời tham gia từ các nhóm khác.
              </p>
            </div>
            {workflowContext?.academic?.issues?.includes('ACADEMIC_PROFILE_NOT_VERIFIED') ? (
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-canvas px-5 py-2.5 text-xs font-bold text-ink transition-colors hover:border-primary hover:text-primary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">badge</span>
                Xem trạng thái hồ sơ học vụ
              </button>
            ) : permissions.canCreateTeam ? (
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-primary transition-colors hover:bg-primary-hover"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                Bắt đầu tạo nhóm ngay
              </button>
            ) : (
              <p role="status" className="rounded-lg border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-xs font-medium text-status-warning-text">
                {createTeamBlockedMessage}
              </p>
            )}
          </div>

          {/* Received invitations box */}
          <TeamInvitationsPanel
            sentInvitations={[]}
            receivedInvitations={receivedInvitations}
            isLeader={false}
            rosterLocked={false}
            candidates={candidates}
            candidateSearch={candidateSearch}
            candidateLoading={isLoadingCandidates}
            candidateError={candidateError?.message}
            onCandidateSearchChange={setCandidateSearch}
            onCandidatePageChange={setCandidatePage}
            onRetryCandidates={() => void retryCandidates()}
            isMutationPending={isMutationPending}
            onSendInvitation={async () => {}}
            onCancelInvitation={async () => {}}
            onAcceptInvitation={handleAcceptInvitation}
            onRejectInvitation={handleRejectInvitation}
          />
        </div>
      ) : (
        /* When Student HAS A TEAM */
        <div className="flex flex-col gap-5">
          <section className="ui-tactile-card px-5 py-4" aria-label="Thông tin nhóm">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="ui-code-pill">{team.code}</span>
                  <h2 className="font-heading text-lg font-bold text-ink">{team.name}</h2>
                </div>
                {team.description && (
                  <p className="max-w-3xl text-sm text-ink-soft">{team.description}</p>
                )}
                {rosterLocked && <p className="text-sm text-ink-muted">Danh sách thành viên đã được chốt theo hồ sơ đồ án.</p>}
                {isN1ClosedReadOnly && (
                  <p role="status" className="text-xs font-medium text-status-warning-text">
                    Hết hạn đăng ký nhóm — Nhóm đang ở chế độ chỉ đọc; liên hệ Khoa nếu cần hỗ trợ ngoại lệ.
                  </p>
                )}
              </div>

              {!rosterLocked && (permissions.canRefreshEligibility || (team.eligibility.canRegister && permissions.canCreateProjectDraft)) && (
                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  {permissions.canRefreshEligibility && (
                    <button
                      type="button"
                      disabled={isMutationPending('refresh-eligibility', team.id)}
                      onClick={() => void handleRefreshEligibility()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3.5 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">verified</span>
                      <span>{isMutationPending('refresh-eligibility', team.id) ? 'Đang kiểm tra…' : 'Kiểm tra điều kiện'}</span>
                    </button>
                  )}
                  {team.eligibility.canRegister && permissions.canCreateProjectDraft && (
                    <button
                      type="button"
                      onClick={() => navigate('/project/source')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white shadow-primary transition-colors hover:bg-primary-hover"
                    >
                      <span>Đăng ký đề tài</span>
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          <StatTileRow
            tiles={[
              {
                icon: 'groups',
                label: 'Sĩ số nhóm',
                value: `${team.members.length} / ${maxTeamSize ?? '—'}`,
                caption: `${team.members.length} / ${maxTeamSize ?? '—'} thành viên`,
                hero: true,
              },
              {
                icon: 'hub',
                label: 'Hình thức đồ án',
                value: team.academicScope?.projectMode === 'INTERDISCIPLINARY' ? 'Liên ngành' : 'Đơn ngành',
                caption: team.academicScope?.requirements?.length
                  ? `${team.academicScope.requirements.length} chuyên ngành tham gia`
                  : 'Theo cấu hình kỳ đồ án',
              },
              {
                icon: 'mail',
                label: 'Lời mời đang chờ',
                value: pendingInviteCount,
                caption: rosterLocked ? 'Danh sách thành viên đã chốt' : 'Lời mời gửi đi & nhận được',
                tone: pendingInviteCount > 0 ? 'warning' : 'neutral',
              },
              {
                icon: 'verified',
                label: 'Trạng thái điều kiện',
                value: team.status === 'ELIGIBLE' ? 'Đủ điều kiện' : team.status === 'LOCKED' ? 'Đã khóa' : 'Đang lập nhóm',
                caption: team.eligibility.canRegister ? 'Sẵn sàng đăng ký đề tài' : 'Xem tab Điều kiện & Chứng chỉ',
                tone: team.status === 'ELIGIBLE' ? 'success' : 'warning',
              },
            ]}
          />

          {leaderChangeRequests.some((request) => request.status === 'PENDING') && (
            <section className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-xs text-status-warning-text">
              <div className="flex items-center gap-2 font-bold">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">hourglass_top</span>
                Yêu cầu đổi trưởng nhóm đang chờ người phụ trách duyệt
              </div>
              {leaderChangeRequests.filter((request) => request.status === 'PENDING').map((request) => {
                const target = team.members.find((member) => member.userId === request.newLeaderUserId)
                const approverLabel = request.mentorName ? `GVHD: ${request.mentorName}` : 'Khoa chủ trì'
                return (
                  <div key={request.id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p>
                      {target?.fullName ?? 'Thành viên được đề cử'}
                      {' · ' + approverLabel}
                      {' · gửi lúc ' + new Date(request.requestedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })}
                    </p>
                    {isLeader && (
                      <button
                        type="button"
                        disabled={isMutationPending('cancel-leader-change', request.id)}
                        onClick={() => void handleCancelLeaderChange(request.id)}
                        className="rounded-md border border-current px-2.5 py-1 text-xs font-semibold hover:bg-white/40 disabled:opacity-50"
                      >
                        Hủy yêu cầu
                      </button>
                    )}
                  </div>
                )
              })}
            </section>
          )}

          {/* High-Contrast V2 Section Tabs */}
          <WorkspaceTabs
            ariaLabel="Phân mục quản lý nhóm"
            activeId={effectiveTab}
            onChange={(next) => setActiveTab(next)}
            tabs={[
              { id: 'roster' as const, label: 'Thành viên & Phân công', icon: 'group', count: team.members.length },
              ...(showInvitationsTab
                ? [{ id: 'invitations' as const, label: 'Lời mời & Ứng viên', icon: 'mail', count: pendingInviteCount > 0 ? pendingInviteCount : null, badgeTone: pendingInviteCount > 0 ? ('warning' as const) : ('default' as const) }]
                : []),
              { id: 'eligibility' as const, label: 'Điều kiện & Chứng chỉ', icon: 'verified' },
              { id: 'ai' as const, label: 'Phân tích kỹ năng AI', icon: 'auto_awesome' },
            ]}
          />

          {effectiveTab === 'roster' && (
            <div className="space-y-5">
              <TeamRosterTable
                members={team.members}
                currentUserId={currentUserId}
                currentUserStudentCode={profile?.studentCode ?? undefined}
                majorNames={majorNames}
                isLeader={permissions.canManageRoster}
                rosterLocked={rosterLocked}
                canTransferLeader={canTransferLeader}
                requiresLeaderApproval={Boolean(requiresMentorApproval)}
                onRemoveMember={handleRemoveMember}
                onOpenTransferLeader={() => setIsTransferModalOpen(true)}
              />
              {!rosterLocked && team.academicScope && (
                <StructuredResponsibilitiesPanel teamId={team.id} scope={team.academicScope} majorNames={majorNames} canEdit={permissions.canConfigureScope} onSaved={retry} />
              )}
            </div>
          )}

          {effectiveTab === 'invitations' && showInvitationsTab && (
            <TeamInvitationsPanel
              sentInvitations={sentInvitations}
              memberNames={Object.fromEntries(team.members.map(member => [member.userId, member.fullName]))}
              receivedInvitations={receivedInvitations}
              isLeader={permissions.canInvite}
              rosterLocked={rosterLocked}
              unfilledMajors={unfilledMajors}
              candidates={candidates}
              candidateSearch={candidateSearch}
              candidateMajorId={candidateMajorId}
              candidateLoading={isLoadingCandidates}
              candidateError={candidateError?.message}
              onCandidateSearchChange={setCandidateSearch}
              onCandidateMajorIdChange={setCandidateMajorId}
              onCandidatePageChange={setCandidatePage}
              onRetryCandidates={() => void retryCandidates()}
              isMutationPending={isMutationPending}
              onSendInvitation={handleSendInvitation}
              onCancelInvitation={handleCancelInvitation}
              onAcceptInvitation={handleAcceptInvitation}
              onRejectInvitation={handleRejectInvitation}
            />
          )}

          {effectiveTab === 'eligibility' && (
            <div className="space-y-5">
              {!rosterLocked && <StudentQualificationCard key={currentUserId} onSubmitted={management.refreshAll} />}
              {!rosterLocked && <TeamEligibilitySummary
                team={team}
                majorNames={majorNames}
                canRefresh={permissions.canRefreshEligibility}
                refreshPending={isMutationPending('refresh-eligibility', team.id)}
                canContinueToRegistration={team.eligibility.canRegister && permissions.canCreateProjectDraft}
                onRefresh={handleRefreshEligibility}
                onContinueToRegistration={() => navigate('/project/source')}
              />}
              {!rosterLocked && <AcademicScopePanel
                teamId={team.id}
                period={period}
                workflowContext={workflowContext}
                scope={team.academicScope}
                canConfigure={permissions.canConfigureScope}
                onSaved={retry}
                fallbackOrganizationId={team.members.find((member) => member.userId === currentUserId)?.organizationId}
                fallbackMajorId={profile?.majorId}
              />}
              <EligibilityHistoryPanel teamId={team.id} majorNames={majorNames} canCheck={permissions.canRefreshEligibility} defaultOpen onChanged={() => { retry() }} />
            </div>
          )}

          {effectiveTab === 'ai' && (
            <TeamSkillGapPanel teamId={team.id} />
          )}
        </div>
      )}

      {/* Modals */}
      {isCreateModalOpen && permissions.canCreateTeam && (
        <CreateTeamModal
          isOpen={isCreateModalOpen}
          semesterId={semester?.id}
          semesterName={semester?.name ?? 'Học kỳ hiện tại'}
          maxTeamSize={period?.maxTeamSize}
          majors={academicMajors}
          defaultMajorId={profile?.majorId}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateTeam}
        />
      )}

      {team && (
        <UpdateTeamModal
          isOpen={isUpdateModalOpen}
          team={team}
          onClose={() => setIsUpdateModalOpen(false)}
          onSubmit={handleUpdateTeam}
          isPending={isMutationPending('update', team.id)}
        />
      )}

      {team && isTransferModalOpen && (
        <TransferLeaderModal
          isOpen={isTransferModalOpen}
          members={team.members}
          currentUserId={currentUserId}
          requiresMentorApproval={requiresMentorApproval}
          mentorName={activeMentor?.supervisorName ?? null}
          onClose={() => setIsTransferModalOpen(false)}
          onSubmit={handleTransferLeader}
        />
      )}

      {/* Disband Team Confirmation Dialog */}
      {isDisbandConfirmOpen && (
        <Modal
          open
          title="Giải tán nhóm đồ án?"
          description={`Nhóm ${team?.name ?? ''} chỉ còn 1 thành viên. Sau khi giải tán, toàn bộ lời mời đang chờ sẽ tự hủy và bạn có thể tạo nhóm mới hoặc gia nhập nhóm khác trong đợt đăng ký nhóm.`}
          busy={isMutationPending('disband', team?.id)}
          onClose={() => setIsDisbandConfirmOpen(false)}
        >
          <div className="app-modal__actions">
            <button
              type="button"
              onClick={() => setIsDisbandConfirmOpen(false)}
              disabled={isMutationPending('disband', team?.id)}
              className="app-modal__button"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleDisbandTeam()}
              disabled={isMutationPending('disband', team?.id)}
              className="app-modal__button app-modal__button--danger"
            >
              {isMutationPending('disband', team?.id) ? 'Đang xử lý...' : 'Xác nhận giải tán nhóm'}
            </button>
          </div>
        </Modal>
      )}

      {/* Leave Team Confirmation Dialog */}
      {isLeaveConfirmOpen && (
        <Modal open title="Rời khỏi nhóm đồ án?" description={`Bạn sẽ không còn là thành viên của nhóm ${team?.name ?? ''}. Trưởng nhóm cần bàn giao trước khi rời nhóm.`} busy={isMutationPending('leave', team?.id)} onClose={() => setIsLeaveConfirmOpen(false)}>
            <div className="app-modal__actions">
              <button
                type="button"
                onClick={() => setIsLeaveConfirmOpen(false)}
                disabled={isMutationPending('leave', team?.id)}
                className="app-modal__button"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleLeaveTeam}
                disabled={isMutationPending('leave', team?.id)}
                className="app-modal__button app-modal__button--danger"
              >
                {isMutationPending('leave', team?.id) ? 'Đang xử lý...' : 'Xác nhận rời nhóm'}
              </button>
            </div>
        </Modal>
      )}
    </div>
  )
}


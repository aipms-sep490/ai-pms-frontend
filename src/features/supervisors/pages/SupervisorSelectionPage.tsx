import { dateTimeLabel } from '../../execution/execution-utils'
import { displayLabel } from '../../../components/ui/display-label'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../../components/ui/Avatar'
import { Button } from '../../../components/ui/Button'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { Modal } from '../../../components/ui/Modal'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { useStudentJourney } from '../../../app/context'
import { useSupervisorSelection, type SupervisorAssignmentType } from '../hooks/useSupervisorSelection'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { SupervisorRecommendationPanel } from '../components/SupervisorRecommendationPanel'
import { env } from '../../../app/config/env'
import { PageLoading } from '../../../components/ui/PageLoading'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import type { BadgeTone } from '../../../components/ui/status-badge-tone'
import type { SupervisorCandidateDto } from '../../../types/backend'

interface Slot { key: string; type: SupervisorAssignmentType; majorId?: number; label: string }

/** PENDING/ACCEPTED/REJECTED/CANCELLED/EXPIRED/RELEASED per SupervisorRequestDto.status — ACCEPTED
 * is the only terminal success; REJECTED needs the leader's attention; CANCELLED/EXPIRED/RELEASED
 * are all closed-without-action, shown as neutral so they read as history, not as a pending task. */
function requestStatusTone(status: string): BadgeTone {
  switch (status.toUpperCase()) {
    case 'ACCEPTED': return 'success'
    case 'PENDING': return 'warning'
    case 'REJECTED': return 'danger'
    default: return 'neutral'
  }
}

function slotLabel(assignmentType: string | undefined, majorId: number | null | undefined, majorName: (id: number) => string): string {
  return assignmentType === 'DISCIPLINE_MENTOR' ? `Mentor — ${majorId != null ? majorName(majorId) : 'ngành'}` : 'GVHD chính'
}

export function SupervisorSelectionPage() {
  const journey = useStudentJourney()
  const selection = useSupervisorSelection({
    project: journey.project,
    team: journey.team,
    profile: journey.profile,
    actions: journey.projectActions,
    refreshAll: journey.refreshAll,
  })
  const majorNamesMap = useMemo(
    () => Object.fromEntries((journey.project?.majors ?? []).map((item) => [item.majorId, item.majorName])),
    [journey.project],
  )
  const majorName = (majorId: number) => majorNamesMap[majorId] ?? 'Chuyên ngành'
  const activeMentorAssignments = useMemo(
    () => selection.assignments.filter((item) => !item.endedAt && item.assignmentType === 'DISCIPLINE_MENTOR'),
    [selection.assignments],
  )
  const primaryCoveredMajors = useMemo(() => {
    if (!selection.activeAssignment) return []
    const projectMajors = journey.project?.majors ?? []
    if (projectMajors.length <= 1) return []
    const explicitMentorMajorIds = new Set(
      activeMentorAssignments.map((item) => item.majorId).filter((id): id is number => id != null),
    )
    const missingSet = new Set(selection.missingMentorMajorIds)
    return projectMajors.filter((m) => !explicitMentorMajorIds.has(m.majorId) && !missingSet.has(m.majorId))
  }, [activeMentorAssignments, journey.project?.majors, selection.activeAssignment, selection.missingMentorMajorIds])
  const slotOptions: Slot[] = [
    ...(!selection.activeAssignment && selection.canSend ? [{ key: 'PRIMARY', type: 'PRIMARY' as const, label: 'GVHD chính' }] : []),
    ...selection.missingMentorMajorIds.map((majorId) => ({ key: `MENTOR-${majorId}`, type: 'DISCIPLINE_MENTOR' as const, majorId, label: `Mentor — ${majorName(majorId)}` })),
  ]
  const activeSlot = slotOptions.find((option) => option.key === selection.slotKey) ?? slotOptions[0] ?? null

  const [selectedCandidate, setSelectedCandidate] = useState<SupervisorCandidateDto | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null)
  const [message, setMessage] = useState('')
  const [onlyAvailable, setOnlyAvailable] = useState(false)
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [sortBy, setSortBy] = useState<'default' | 'slots_desc' | 'name_asc'>('default')
  const selected = selectedCandidate
    ? selection.candidates.find((candidate) => candidate.id === selectedCandidate.id) ?? selectedCandidate
    : null

  const departmentOptions = useMemo(() => {
    const set = new Set<string>()
    selection.candidates.forEach((c) => { if (c.departmentName) set.add(c.departmentName) })
    return [...set].sort((a, b) => a.localeCompare(b, 'vi-VN'))
  }, [selection.candidates])

  const visibleCandidates = useMemo(() => {
    const filtered = selection.candidates.filter((c) => {
      if (onlyAvailable && c.remainingSlots <= 0) return false
      if (departmentFilter && c.departmentName !== departmentFilter) return false
      return true
    })
    if (sortBy === 'default') return filtered
    return [...filtered].sort((a, b) =>
      sortBy === 'slots_desc'
        ? b.remainingSlots - a.remainingSlots
        : a.fullName.localeCompare(b.fullName, 'vi-VN'),
    )
  }, [selection.candidates, onlyAvailable, departmentFilter, sortBy])

  const candidatePager = useClientPagination(visibleCandidates, 10)
  const requestPager = useClientPagination(selection.requests, 10)

  const choose = (candidate: SupervisorCandidateDto) => { setSelectedCandidate(candidate); setSelectedSlot(activeSlot) }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !selectedSlot) return
    const sent = await selection.send(selected, message, selectedSlot.type, selectedSlot.majorId)
    if (sent) { setSelectedCandidate(null); setSelectedSlot(null); setMessage('') }
  }

  if (journey.isLoading || selection.loading) return <div className="p-6"><PageLoading label="Đang tải quy trình chọn giảng viên hướng dẫn…" /></div>
  if (!journey.project) return (
    <WorkspacePage size="standard" eyebrow="Phân công hướng dẫn" title="Chọn giảng viên hướng dẫn" backTo="/project/overview">
      <div className="rounded-xl border border-hairline bg-card p-6 text-center shadow-xs">
        <p className="text-sm font-medium text-ink">Bạn chưa có đồ án để thực hiện bước này.</p>
        <p className="mt-1 text-xs text-ink-muted">Nhóm cần hoàn thiện điều kiện và tạo bản nháp đề cương trước khi mời giảng viên hướng dẫn.</p>
        <Link to="/project/register" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover">
          Tạo bản nháp đề cương
        </Link>
      </div>
    </WorkspacePage>
  )
  if (selection.error?.kind === 'authentication') return <p className="p-6"><Link to="/login">Đăng nhập lại để tiếp tục.</Link></p>

  const hasFilters = Boolean(selection.query.search.trim() || selection.query.expertise.trim() || onlyAvailable || departmentFilter || sortBy !== 'default')
  const clearAllFilters = () => {
    setOnlyAvailable(false)
    setDepartmentFilter('')
    setSortBy('default')
    void selection.applyFilters({ search: '', expertise: '' })
  }

  return (
    <WorkspacePage
      size="wide"
      className="mk-page-enter space-y-6"
      eyebrow={`${journey.project.code} · ${projectStatusLabel(journey.project.status)}`}
      title={selection.activeAssignment ? 'Giảng viên hướng dẫn' : 'Chọn giảng viên hướng dẫn'}
      description={selection.activeAssignment
        ? (selection.missingMentorMajorIds.length > 0
          ? 'Đã có GVHD chính (kiêm nhiệm chuyên ngành của thầy/cô). Nhóm chỉ cần mời thêm Mentor cho các chuyên ngành còn lại.'
          : 'Xem phân công hiện tại và lịch sử yêu cầu hướng dẫn của nhóm.')
        : 'Mời GVHD chính ngay khi đề cương còn là bản nháp — không cần chờ Bộ môn duyệt. Với đồ án liên ngành, GVHD chính sẽ tự động kiêm nhiệm chuyên ngành của thầy/cô và nhóm chỉ cần mời thêm Mentor cho các ngành còn lại.'}
    >
      {selection.error ? <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{selection.error.message}<Button className="ml-3" size="sm" variant="secondary" onClick={() => void selection.refresh(true)}>Tải lại</Button></section> : null}

      {selection.activeAssignment ? (
        <section className="rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-5 text-ink shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined mt-0.5 text-[20px] text-status-success-text" aria-hidden="true">check_circle</span>
              <div className="space-y-1.5">
                <h2 className="font-bold text-ink">Đã có phân công hướng dẫn chính thức</h2>
                <p className="text-sm text-ink-soft">
                  <strong>GVHD chính:</strong> {selection.activeAssignment.supervisorName} · phân công lúc {dateTimeLabel(selection.activeAssignment.assignedAt)}
                </p>
                {primaryCoveredMajors.length > 0 && (
                  <p className="text-xs font-medium text-status-success-text">
                    Đã tự động kiêm nhiệm chuyên ngành {primaryCoveredMajors.map((m) => m.majorName).join(', ')} — không cần mời thêm Mentor riêng cho chuyên ngành này.
                  </p>
                )}
                {activeMentorAssignments.length > 0 && (
                  <ul className="space-y-1 pt-1 text-sm text-ink-soft">
                    {activeMentorAssignments.map((mentor) => (
                      <li key={mentor.id}>
                        <strong>{slotLabel(mentor.assignmentType, mentor.majorId, majorName)}:</strong> {mentor.supervisorName} · phân công lúc {dateTimeLabel(mentor.assignedAt)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <StatusBadge tone="success" label="Đang hoạt động" />
          </div>
        </section>
      ) : null}

      <section className="workspace-surface p-5">
        <h2 className="text-base font-bold text-ink">Yêu cầu hướng dẫn</h2>
        {selection.requests.length ? (
          <>
            <ul className="mt-3 divide-y divide-hairline">{requestPager.paginatedItems.map((request) => <li key={request.id} className="py-3 text-sm text-ink">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={requestStatusTone(request.status)} label={displayLabel(request.status)} />
                <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${request.assignmentType === 'DISCIPLINE_MENTOR' ? 'border-tag-se/25 bg-tag-se-bg text-tag-se' : 'border-primary/25 bg-primary-subtle text-primary'}`}>
                  {slotLabel(request.assignmentType, request.majorId, majorName)}
                </span>
                <span>· {request.supervisorName?.trim() || selection.assignments.find(item => item.supervisorProfileId === request.supervisorProfileId)?.supervisorName || selection.candidates.find(item => item.id === request.supervisorProfileId)?.fullName || 'Chưa tải được tên giảng viên'}</span>
                <span className="text-xs text-ink-muted">· gửi lúc {dateTimeLabel(request.requestedAt)}</span>
                {request.status === 'PENDING' && request.expiresAt ? <span className="text-xs text-ink-muted">· hết hạn lúc {dateTimeLabel(request.expiresAt)}</span> : null}
              </div>
              {request.requestMessage ? <p className="mt-1 text-ink-soft">Lời nhắn: {request.requestMessage}</p> : null}
              {request.responseMessage ? <p className="mt-1 text-ink-soft">Phản hồi: {request.responseMessage}</p> : null}
              {request.status === 'PENDING' && selection.isLeader ? <Button className="mt-2" size="sm" variant="danger" disabled={selection.cancelPending !== null} onClick={() => void selection.cancel(request)}>Hủy yêu cầu</Button> : null}
              {request.status === 'REJECTED' ? <p className="mt-2 text-xs text-ink-muted">Bạn có thể chọn một giảng viên phù hợp khác.</p> : null}
              {request.status === 'EXPIRED' ? <p className="mt-2 text-xs text-ink-muted">Lời mời đã quá hạn phản hồi. Bạn có thể gửi lại cho vị trí này.</p> : null}
            </li>)}</ul>
            {requestPager.showPagination && (
              <div className="mt-3 border-t border-hairline pt-3">
                <Pagination
                  page={requestPager.page}
                  pages={requestPager.pages}
                  total={requestPager.total}
                  pageSize={requestPager.pageSize}
                  onPage={requestPager.setPage}
                  onPageSizeChange={requestPager.setPageSize}
                />
              </div>
            )}
          </>
        ) : <p className="mt-2 text-sm text-ink-muted">Chưa có yêu cầu hướng dẫn.</p>}
      </section>

      {env.supervisorRecommendationEnabled && (selection.canSend || selection.canSendMentor) && journey.project && activeSlot && <SupervisorRecommendationPanel
        key={`${journey.project.id}:${activeSlot.key}`}
        projectId={journey.project.id}
        assignmentType={activeSlot.type}
        majorId={activeSlot.majorId}
        majorNames={majorNamesMap}
        candidateIds={selection.candidateLoading || hasFilters ? undefined : new Set(selection.candidates.map(candidate => candidate.id))}
        onPickCandidate={choose} />}

      {(!selection.activeAssignment || selection.missingMentorMajorIds.length > 0) && <section className="workspace-surface overflow-hidden">
        {slotOptions.length === 0 ? <p className="p-5 text-sm text-ink-muted">Bạn chưa thể gửi yêu cầu hướng dẫn ở trạng thái hiện tại.</p> : <>
          <div className="border-b border-hairline bg-canvas/60 px-5 py-3.5 text-xs text-ink-soft">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined mt-0.5 text-[18px] text-primary" aria-hidden="true">info</span>
              <div className="space-y-1">
                <p className="font-semibold text-ink">Hướng dẫn chọn giảng viên hướng dẫn</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  <li>Bạn có thể mời <strong>GVHD chính</strong> ngay khi đề cương đang ở trạng thái <strong>Bản nháp</strong> (không cần chờ Bộ môn duyệt).</li>
                  {slotOptions.length > 1 || activeMentorAssignments.length > 0 || (journey.project.majors?.length ?? 0) > 1 ? (
                    <li>Với đồ án <strong>Liên ngành</strong>, nên mời <strong>GVHD chính</strong> trước — khi thầy/cô chấp nhận, chuyên ngành của thầy/cô sẽ tự động được kiêm nhiệm và nhóm chỉ cần mời thêm <strong>Mentor</strong> cho các ngành còn lại.</li>
                  ) : null}
                  <li>Dùng thanh tìm kiếm / bộ lọc bên dưới để chọn giảng viên còn slot trống; mỗi giảng viên chỉ đảm nhận 1 vai trò trong cùng đồ án.</li>
                </ul>
              </div>
            </div>
          </div>
          <div className="border-b border-hairline px-5 py-4">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">Mời cho vị trí</p>
            {slotOptions.length > 1 ? <div className="flex flex-wrap items-center gap-2">
              {slotOptions.map((option) => <button key={option.key} type="button" aria-pressed={activeSlot?.key === option.key}
                onClick={() => { selection.setSlotKey(option.key); setSelectedCandidate(null); setSelectedSlot(null) }}
                className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${activeSlot?.key === option.key ? 'border-primary bg-primary text-white' : 'border-hairline bg-card text-ink-soft hover:bg-canvas'}`}>
                {option.label}
              </button>)}
            </div> : <p className="text-sm font-semibold text-ink">{activeSlot?.label}</p>}
          </div>

          <FilterToolbar
            embedded
            search={selection.query.search}
            onSearchChange={(val) => void selection.applyFilters({ search: val, expertise: selection.query.expertise })}
            searchLabel="Tìm giảng viên"
            searchPlaceholder="Tìm theo tên giảng viên…"
            controls={
              <>
                <input
                  aria-label="Chuyên môn"
                  type="search"
                  placeholder="Lọc theo chuyên môn (AI, Web…)"
                  value={selection.query.expertise}
                  onChange={(e) => {
                    const nextExpertise = e.target.value
                    selection.setQuery((current) => ({ ...current, expertise: nextExpertise }))
                    void selection.applyFilters({ search: selection.query.search, expertise: nextExpertise })
                  }}
                  className="min-h-9 rounded-lg border border-line-strong bg-card px-3 text-xs text-ink outline-none focus:border-primary"
                />
                {departmentOptions.length > 1 && (
                  <select aria-label="Khoa / Bộ môn" value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
                    <option value="">Tất cả khoa / bộ môn</option>
                    {departmentOptions.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
                  </select>
                )}
                <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-card px-3 text-xs font-semibold text-ink-soft">
                  <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="accent-primary" />
                  Chỉ hiện GV còn slot
                </label>
              </>
            }
            sort={{
              value: sortBy,
              onChange: (val) => setSortBy(val as 'default' | 'slots_desc' | 'name_asc'),
              options: [
                { value: 'default', label: 'Mặc định' },
                { value: 'slots_desc', label: 'Nhiều slot trống nhất' },
                { value: 'name_asc', label: 'Tên A–Z' },
              ],
            }}
            hasActiveFilters={hasFilters}
            onClearAll={clearAllFilters}
            resultSummary={selection.candidateLoading ? 'Đang tải danh sách giảng viên…' : `${visibleCandidates.length} / ${selection.candidates.length} giảng viên`}
            pagination={candidatePager.showPagination ? { page: candidatePager.page, pages: candidatePager.pages, total: candidatePager.total, pageSize: candidatePager.pageSize, busy: selection.candidateLoading, onPage: candidatePager.setPage } : undefined}
          />

          <div className="p-5">
            {selection.candidateLoading && visibleCandidates.length === 0 ? (
              <p role="status" className="text-sm text-ink-muted">Đang lọc danh sách giảng viên…</p>
            ) : visibleCandidates.length === 0 ? (
              <div className="py-4 text-center text-sm text-ink-muted">
                <p>Không có giảng viên phù hợp với điều kiện của đồ án.</p>
                {hasFilters && <button type="button" onClick={clearAllFilters} className="mt-2 font-semibold text-primary underline">Xóa bộ lọc</button>}
              </div>
            ) : (
              <>
                <ul className="divide-y divide-hairline">
                  {candidatePager.paginatedItems.map((candidate) => {
                    const effectiveLimit = candidate.profileLimit != null && candidate.profileLimit > 0
                      ? Math.min(candidate.profileLimit, candidate.semesterLimit)
                      : candidate.semesterLimit
                    return (
                    <li key={candidate.id} className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                      <div className="flex min-w-0 items-start gap-3">
                        <Avatar name={candidate.fullName} size="md" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-ink">{candidate.fullName}</h3>
                            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${candidate.remainingSlots > 0 ? 'border-status-success-border bg-status-success-bg text-status-success-text' : 'border-hairline bg-canvas text-ink-muted'}`}>
                              Còn {candidate.remainingSlots}/{effectiveLimit} vị trí
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">{candidate.departmentName} · Đang hướng dẫn {candidate.activeProjects} đồ án</p>
                          {candidate.bio ? <p className="mt-1.5 text-sm text-ink-soft">{candidate.bio}</p> : null}
                          <p className="mt-1.5 text-xs text-ink-muted">Chuyên môn: {candidate.expertise.map((item) => item.name).join(', ') || 'Chưa cập nhật'}</p>
                        </div>
                      </div>
                      <Button className="mt-2 md:mt-0" size="sm" variant="secondary" disabled={!activeSlot || selection.sendRequestPending} onClick={() => choose(candidate)}>
                        {slotOptions.length > 1 ? `Chọn cho ${activeSlot?.label}` : 'Chọn giảng viên'}
                      </Button>
                    </li>
                    )
                  })}
                </ul>
                {candidatePager.showPagination && (
                  <div className="mt-3 border-t border-hairline pt-3">
                    <Pagination
                      page={candidatePager.page}
                      pages={candidatePager.pages}
                      total={candidatePager.total}
                      pageSize={candidatePager.pageSize}
                      onPage={candidatePager.setPage}
                      onPageSizeChange={candidatePager.setPageSize}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </>}
      </section>}

      <Modal
        open={Boolean(selected && selectedSlot)}
        title={selected && selectedSlot ? `Gửi yêu cầu tới ${selected.fullName}` : 'Gửi yêu cầu hướng dẫn'}
        description={selectedSlot ? `Vị trí mời: ${selectedSlot.label}` : undefined}
        busy={selection.sendRequestPending}
        onClose={() => { setSelectedCandidate(null); setSelectedSlot(null) }}
      >
        {selected && selectedSlot ? <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div>
            <label htmlFor="request-message" className="block text-xs font-semibold text-ink-soft">Lời nhắn (tùy chọn)</label>
            <textarea id="request-message" rows={4} className="mt-1.5 w-full rounded-lg border border-line-strong bg-card p-3 text-sm text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20" placeholder="Giới thiệu ngắn về hướng đề tài và kỳ vọng của nhóm…" value={message} onChange={(event) => setMessage(event.target.value)} />
          </div>
          <div className="app-modal__actions">
            <button type="button" className="app-modal__button" disabled={selection.sendRequestPending} onClick={() => { setSelectedCandidate(null); setSelectedSlot(null) }}>Hủy</button>
            <button type="submit" className="app-modal__button app-modal__button--primary" disabled={selection.sendRequestPending}>Gửi yêu cầu</button>
          </div>
        </form> : null}
      </Modal>
    </WorkspacePage>
  )
}

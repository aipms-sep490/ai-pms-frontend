import { useMemo, useState } from 'react'
import { Avatar } from '../../../components/ui/Avatar'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { Pagination } from '../../../components/ui/Pagination'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import type { PagedResult, TeamInvitationCandidateDto, TeamInvitationDto } from '../../../types/backend'
import { dateTimeLabel } from '../../execution/execution-utils'

interface TeamInvitationsPanelProps {
  sentInvitations: TeamInvitationDto[]
  memberNames?: Record<number, string>
  receivedInvitations: TeamInvitationDto[]
  isLeader: boolean
  rosterLocked: boolean
  /** Scope majors available for candidate filtering (remains usable even when remaining === 0). */
  unfilledMajors?: { majorId: number; majorName?: string; remaining: number }[]
  candidates: PagedResult<TeamInvitationCandidateDto>
  candidateSearch: string
  candidateMajorId?: number | null
  candidateLoading: boolean
  candidateError?: string | null
  onCandidateSearchChange: (value: string) => void
  onCandidateMajorIdChange?: (majorId: number | null) => void
  onCandidatePageChange: (page: number) => void
  onRetryCandidates: () => void
  isMutationPending: (action: string, id?: number) => boolean
  onSendInvitation?: (invitedUserId: number, message?: string) => Promise<void>
  onCancelInvitation: (invitationId: number) => Promise<void>
  onAcceptInvitation: (invitationId: number) => Promise<void>
  onRejectInvitation: (invitationId: number) => Promise<void>
}

export function TeamInvitationsPanel({
  sentInvitations,
  memberNames = {},
  receivedInvitations,
  isLeader,
  rosterLocked,
  unfilledMajors = [],
  candidates,
  candidateSearch,
  candidateMajorId,
  candidateLoading,
  candidateError,
  onCandidateSearchChange,
  onCandidateMajorIdChange,
  onCandidatePageChange,
  onRetryCandidates,
  isMutationPending,
  onSendInvitation,
  onCancelInvitation,
  onAcceptInvitation,
  onRejectInvitation,
}: TeamInvitationsPanelProps) {
  const [activeTab, setActiveTab] = useState<'sent' | 'received'>(() => (!isLeader && sentInvitations.length === 0 ? 'received' : 'sent'))
  const [message, setMessage] = useState('')
  const [localMajorFilter, setLocalMajorFilter] = useState<number | null>(null)
  const majorFilter = candidateMajorId !== undefined ? candidateMajorId : localMajorFilter
  const handleMajorFilterChange = (nextMajorId: number | null) => {
    if (onCandidateMajorIdChange) {
      onCandidateMajorIdChange(nextMajorId)
    } else {
      setLocalMajorFilter(nextMajorId)
    }
  }
  const [inviteStatusFilter, setInviteStatusFilter] = useState('')
  const [inviteSearch, setInviteSearch] = useState('')
  // Server query filters by majorId when supported; client guard keeps results consistent on older BE responses.
  const visibleCandidates = majorFilter == null ? candidates.items : candidates.items.filter((candidate) => candidate.majorId === majorFilter)
  const personName = (id: number) => memberNames[id] || candidates.items.find(candidate => candidate.userId === id)?.fullName
  const statusLabel = (status: string) => ({ PENDING: 'Đang chờ phản hồi', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Đã từ chối', CANCELLED: 'Đã hủy', EXPIRED: 'Đã hết hạn' }[status] || 'Chưa có thông tin')

  const filteredSent = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase()
    return sentInvitations.filter(inv => {
      if (inviteStatusFilter && inv.status !== inviteStatusFilter) return false
      if (q) {
        const hay = `${inv.invitedUserName ?? ''} ${memberNames[inv.invitedUserId] ?? ''} ${inv.message ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [sentInvitations, inviteStatusFilter, inviteSearch, memberNames])

  const filteredReceived = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase()
    return receivedInvitations.filter(inv => {
      if (inviteStatusFilter && inv.status !== inviteStatusFilter) return false
      if (q) {
        const hay = `${inv.teamName ?? ''} ${inv.invitedByName ?? ''} ${inv.message ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [receivedInvitations, inviteStatusFilter, inviteSearch])

  const sentPagination = useClientPagination(filteredSent, 10)
  const receivedPagination = useClientPagination(filteredReceived, 10)
  const clearInviteFilters = () => { setInviteSearch(''); setInviteStatusFilter('') }
  const hasInviteFilters = Boolean(inviteSearch.trim() || inviteStatusFilter)

  const handleSend = async (candidate: TeamInvitationCandidateDto) => {
    if (!onSendInvitation) return
    try {
      await onSendInvitation(candidate.userId, message.trim() || undefined)
      setMessage('')
    } catch { /* The feature hook exposes safe, classified feedback. */ }
  }

  const handleCancel = async (invitationId: number) => {
    try { await onCancelInvitation(invitationId) } catch { /* handled by feature hook */ }
  }

  const handleAccept = async (invitationId: number) => {
    try { await onAcceptInvitation(invitationId) } catch { /* handled by feature hook */ }
  }

  const handleReject = async (invitationId: number) => {
    try { await onRejectInvitation(invitationId) } catch { /* handled by feature hook */ }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-card">
      <div className="flex items-center justify-between gap-4 border-b border-hairline px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('sent')}
            className={`min-h-11 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'sent'
                ? 'border border-primary/20 bg-primary-subtle text-primary'
                : 'text-ink-muted hover:bg-canvas hover:text-ink'
            }`}
          >
            Lời mời đã gửi ({sentInvitations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('received')}
            className={`min-h-11 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'received'
                ? 'border border-primary/20 bg-primary-subtle text-primary'
                : 'text-ink-muted hover:bg-canvas hover:text-ink'
            }`}
          >
            Lời mời đã nhận ({receivedInvitations.length})
          </button>
        </div>
      </div>

      {activeTab === 'sent' && (
        <div className="flex flex-col gap-5 p-5">
          {/* Invite form (for leader only) */}
          {isLeader && !rosterLocked && (
            <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-canvas/50 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">person_add</span>
                    Mời sinh viên vào nhóm
                  </h4>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Nhập họ tên, mã sinh viên (MSSV) hoặc email để tìm đúng thành viên cần mời.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-ink-soft">Tìm sinh viên *</span>
                  <div className="relative">
                    <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-ink-muted" aria-hidden="true">search</span>
                    <input
                      value={candidateSearch}
                      onChange={(event) => onCandidateSearchChange(event.target.value)}
                      placeholder="Tìm theo MSSV, họ tên hoặc email..."
                      aria-label="Tìm sinh viên để mời"
                      className="min-h-11 w-full min-w-0 rounded-lg border border-line-strong bg-card pl-9 pr-9 py-2 text-sm text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                    />
                    {candidateSearch && (
                      <button
                        type="button"
                        aria-label="Xóa từ khóa tìm kiếm"
                        onClick={() => onCandidateSearchChange('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-canvas hover:text-ink"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
                      </button>
                    )}
                  </div>
                </label>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-ink-soft">Lời nhắn đính kèm (tùy chọn)</span>
                  <input
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Ví dụ: Nhóm đang cần bạn phụ trách phần Marketing / Backend..."
                    aria-label="Lời nhắn đính kèm"
                    className="min-h-11 w-full min-w-0 rounded-lg border border-line-strong bg-card px-3 py-2 text-sm text-ink focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-primary/20"
                  />
                </label>
              </div>
              {unfilledMajors.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc ứng viên theo chuyên ngành">
                  <span className="text-xs font-semibold text-ink-muted">Lọc theo ngành:</span>
                  <button
                    type="button"
                    aria-pressed={majorFilter === null}
                    onClick={() => handleMajorFilterChange(null)}
                    className={`min-h-9 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${majorFilter === null ? 'border border-primary/25 bg-primary-subtle text-primary' : 'border border-hairline bg-card text-ink-muted hover:bg-canvas hover:text-ink'}`}
                  >
                    Tất cả ngành
                  </button>
                  {unfilledMajors.map((entry) => (
                    <button
                      key={entry.majorId}
                      type="button"
                      aria-pressed={majorFilter === entry.majorId}
                      onClick={() => handleMajorFilterChange(entry.majorId)}
                      className={`min-h-9 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${majorFilter === entry.majorId ? 'border border-primary/25 bg-primary-subtle text-primary' : 'border border-hairline bg-card text-ink-muted hover:bg-canvas hover:text-ink'}`}
                    >
                      {entry.majorName ?? 'Chuyên ngành khác'}
                      {entry.remaining > 0 ? ` (còn thiếu ${entry.remaining})` : ' (đã đủ tối thiểu)'}
                    </button>
                  ))}
                </div>
              )}
              {candidateSearch.trim().length < 2 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-hairline bg-card px-4 py-6 text-center">
                  <span className="material-symbols-outlined text-[26px] text-ink-muted" aria-hidden="true">person_search</span>
                  <p className="text-xs font-semibold text-ink">
                    {candidateSearch.trim().length === 1
                      ? 'Nhập thêm ít nhất 1 ký tự để tìm sinh viên'
                      : 'Nhập tên, MSSV hoặc email để tìm thành viên muốn mời'}
                  </p>
                  <p className="max-w-md text-xs text-ink-muted">
                    Hệ thống chỉ hiển thị danh sách phù hợp khi bạn nhập từ khóa (tối thiểu 2 ký tự) nhằm tránh hiện toàn bộ sinh viên.
                  </p>
                </div>
              ) : (
                <>
                  {candidateError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs font-medium text-status-error-text">
                      <p>{candidateError}</p>
                      <button type="button" onClick={onRetryCandidates} disabled={candidateLoading} className="min-h-11 shrink-0 rounded-lg border border-current px-3 py-1.5 font-semibold disabled:opacity-50">Thử lại</button>
                    </div>
                  )}
                  <div className="overflow-hidden rounded-lg border border-hairline bg-card divide-y divide-hairline">
                    {candidateLoading && candidates.items.length > 0 && (
                      <div className="bg-primary-subtle/50 px-3.5 py-2 text-xs font-medium text-primary" role="status">
                        Đang cập nhật danh sách ứng viên...
                      </div>
                    )}
                    {candidateLoading && candidates.items.length === 0 ? (
                      <p className="p-4 text-center text-xs text-ink-muted">Đang tìm sinh viên phù hợp...</p>
                    ) : visibleCandidates.length === 0 ? (
                      <p className="p-4 text-center text-xs text-ink-muted">
                        {majorFilter == null
                          ? `Không tìm thấy sinh viên phù hợp với từ khóa "${candidateSearch.trim()}".`
                          : 'Không tìm thấy ứng viên phù hợp cho chuyên ngành đã chọn.'}
                      </p>
                    ) : visibleCandidates.map((candidate) => (
                      <div key={candidate.userId} className="flex flex-wrap items-center justify-between gap-3 p-3.5 transition-colors hover:bg-canvas/60 sm:flex-nowrap">
                        <div className="flex min-w-0 items-center gap-3 text-xs">
                          <Avatar name={candidate.fullName} toneSeed={candidate.userId} size="sm" shape="circle" />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-bold text-ink">{candidate.fullName}</p>
                              {candidate.studentCode && (
                                <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                                  {candidate.studentCode}
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-ink-muted">
                              {candidate.email} · <span className="font-medium text-ink-soft">{candidate.majorCode} — {candidate.majorName}</span>
                            </p>
                          </div>
                        </div>
                        <button type="button" onClick={() => handleSend(candidate)}
                          disabled={!candidate.canInvite || isMutationPending('invite', candidate.userId)}
                          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover active:scale-[0.98] disabled:border disabled:border-hairline disabled:bg-canvas disabled:text-ink-muted disabled:shadow-none">
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            {candidate.invitationStatus === 'PENDING' ? 'schedule' : 'send'}
                          </span>
                          {candidate.invitationStatus === 'PENDING' ? 'Đã mời' : isMutationPending('invite', candidate.userId) ? 'Đang gửi...' : 'Gửi lời mời'}
                        </button>
                      </div>
                    ))}
                  </div>
                  {candidates.totalPages > 1 && (
                    <div className="flex items-center justify-end gap-2 text-xs text-ink-muted">
                      <button type="button" onClick={() => onCandidatePageChange(candidates.page - 1)} disabled={candidates.page <= 1 || candidateLoading}
                        className="min-h-10 rounded-lg border border-hairline bg-card px-3 py-1.5 font-semibold text-ink-soft hover:bg-canvas disabled:opacity-50">Trước</button>
                      <span>Trang {candidates.page}/{candidates.totalPages}</span>
                      <button type="button" onClick={() => onCandidatePageChange(candidates.page + 1)} disabled={candidates.page >= candidates.totalPages || candidateLoading}
                        className="min-h-10 rounded-lg border border-hairline bg-card px-3 py-1.5 font-semibold text-ink-soft hover:bg-canvas disabled:opacity-50">Sau</button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Sent invitations list */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Danh sách lời mời của nhóm
              </h5>
            </div>
            {sentInvitations.length > 0 && (
              <FilterToolbar
                embedded
                debounceMs={0}
                className="mb-3"
                ariaLabel="Bộ lọc lời mời đã gửi"
                search={inviteSearch}
                onSearchChange={setInviteSearch}
                searchLabel="Lọc lời mời đã gửi"
                searchPlaceholder="Lọc lời mời…"
                controls={
                  <label className="ft-select-wrap">
                    <span className="sr-only">Trạng thái lời mời đã gửi</span>
                    <select
                      aria-label="Trạng thái lời mời đã gửi"
                      value={inviteStatusFilter}
                      onChange={(e) => setInviteStatusFilter(e.target.value)}
                      className="ft-select"
                    >
                      <option value="">Tất cả trạng thái</option>
                      <option value="PENDING">Đang chờ phản hồi</option>
                      <option value="ACCEPTED">Đã chấp nhận</option>
                      <option value="REJECTED">Đã từ chối</option>
                      <option value="CANCELLED">Đã hủy</option>
                      <option value="EXPIRED">Đã hết hạn</option>
                    </select>
                  </label>
                }
                hasActiveFilters={hasInviteFilters}
                onClearAll={clearInviteFilters}
                resultSummary={hasInviteFilters ? `${filteredSent.length} / ${sentInvitations.length} lời mời` : undefined}
                pagination={sentPagination.showPagination ? { page: sentPagination.page, pages: sentPagination.pages, total: sentPagination.total, pageSize: sentPagination.pageSize, onPage: sentPagination.setPage } : undefined}
              />
            )}
            {sentInvitations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-hairline bg-canvas p-6 text-center text-xs text-ink-muted">
                Chưa có lời mời nào được gửi đi.
              </div>
            ) : filteredSent.length === 0 ? (
              <div className="rounded-lg border border-dashed border-hairline bg-canvas p-6 text-center text-xs text-ink-muted">
                Không có lời mời nào phù hợp bộ lọc hiện tại.
              </div>
            ) : (
              <>
                <div className="divide-y divide-hairline">
                  {sentPagination.paginatedItems.map((inv) => {
                    const targetUser = inv.invitedUserName || personName(inv.invitedUserId) || 'Sinh viên được mời'
                    const inviterName = inv.invitedByName || personName(inv.invitedBy)

                    return (
                      <div key={inv.id} className="flex flex-wrap items-center justify-between gap-4 p-3.5 hover:bg-canvas sm:flex-nowrap">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={targetUser} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-ink">
                              {targetUser}
                            </div>
                            <div className="text-xs text-ink-muted">
                              {inviterName ? `Người mời: ${inviterName} · ` : ''}Gửi lúc: {dateTimeLabel(inv.createdAt)}
                              {inv.expiresAt && ` • Hết hạn: ${dateTimeLabel(inv.expiresAt)}`}
                            </div>
                            {inv.message && (
                              <p className="mt-1 break-words text-xs italic text-ink-muted">
                                {inv.message}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              inv.status === 'PENDING'
                                ? 'border border-status-warning-border bg-status-warning-bg text-status-warning-text'
                                : inv.status === 'ACCEPTED'
                                  ? 'border border-status-success-border bg-status-success-bg text-status-success-text'
                                  : inv.status === 'REJECTED'
                                    ? 'border border-status-error-border bg-status-error-bg text-status-error-text'
                                    : 'border border-hairline bg-canvas text-ink-muted'
                            }`}
                          >
                            {statusLabel(inv.status)}
                          </span>

                          {isLeader && inv.status === 'PENDING' && !rosterLocked && (
                            <button
                              type="button"
                              disabled={isMutationPending('cancel', inv.id)}
                              onClick={() => handleCancel(inv.id)}
                              className="min-h-11 rounded-lg px-3 py-1.5 text-xs font-semibold text-status-error-text transition-colors hover:bg-status-error-bg disabled:opacity-50"
                            >
                              {isMutationPending('cancel', inv.id) ? 'Đang hủy...' : 'Hủy lời mời'}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {sentPagination.showPagination && (
                  <Pagination
                    page={sentPagination.page}
                    pages={sentPagination.pages}
                    total={sentPagination.total}
                    pageSize={sentPagination.pageSize}
                    onPage={sentPagination.setPage}
                    onPageSizeChange={sentPagination.setPageSize}
                    className="mt-3"
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'received' && (
        <div className="space-y-3 p-5">
          {receivedInvitations.length > 0 && (
            <FilterToolbar
              embedded
              debounceMs={0}
              ariaLabel="Bộ lọc lời mời đã nhận"
              search={inviteSearch}
              onSearchChange={setInviteSearch}
              searchLabel="Lọc lời mời đã nhận"
              searchPlaceholder="Tìm theo tên nhóm hoặc người mời…"
              controls={
                <label className="ft-select-wrap">
                  <span className="sr-only">Trạng thái lời mời đã nhận</span>
                  <select
                    aria-label="Trạng thái lời mời đã nhận"
                    value={inviteStatusFilter}
                    onChange={(e) => setInviteStatusFilter(e.target.value)}
                    className="ft-select"
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="PENDING">Đang chờ phản hồi</option>
                    <option value="ACCEPTED">Đã chấp nhận</option>
                    <option value="REJECTED">Đã từ chối</option>
                    <option value="EXPIRED">Đã hết hạn</option>
                  </select>
                </label>
              }
              hasActiveFilters={hasInviteFilters}
              onClearAll={clearInviteFilters}
              resultSummary={hasInviteFilters ? `${filteredReceived.length} / ${receivedInvitations.length} lời mời` : undefined}
              pagination={receivedPagination.showPagination ? { page: receivedPagination.page, pages: receivedPagination.pages, total: receivedPagination.total, pageSize: receivedPagination.pageSize, onPage: receivedPagination.setPage } : undefined}
            />
          )}
          {receivedInvitations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-hairline bg-canvas p-6 text-center text-xs text-ink-muted">
              Hộp thư rỗng. Bạn chưa nhận được lời mời nào từ các nhóm khác.
            </div>
          ) : filteredReceived.length === 0 ? (
            <div className="rounded-lg border border-dashed border-hairline bg-canvas p-6 text-center text-xs text-ink-muted">
              Không có lời mời nào phù hợp bộ lọc hiện tại.
            </div>
          ) : (
            <>
              <div className="divide-y divide-hairline">
                {receivedPagination.paginatedItems.map((inv) => {
                  const teamTitle = inv.teamName
                    ? (inv.teamName.startsWith('Nhóm') ? `Lời mời từ ${inv.teamName}` : `Lời mời từ nhóm ${inv.teamName}`)
                    : 'Lời mời tham gia nhóm'
                  const inviterName = inv.invitedByName || personName(inv.invitedBy)

                  return (
                    <div key={inv.id} className="flex flex-wrap items-center justify-between gap-4 p-4 hover:bg-canvas sm:flex-nowrap">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-bold text-primary">
                          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">groups</span>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-ink">
                            {teamTitle}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {inviterName ? `Người mời: ${inviterName} · ` : ''}Nhận lúc: {dateTimeLabel(inv.createdAt)}
                            {inv.expiresAt && ` • Hết hạn: ${dateTimeLabel(inv.expiresAt)}`}
                          </div>
                          {inv.message && (
                            <p className="mt-1 break-words rounded border border-hairline bg-canvas p-2 text-xs italic text-ink-muted">
                              {inv.message}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {inv.status === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              disabled={isMutationPending('accept', inv.id)}
                              onClick={() => handleAccept(inv.id)}
                              className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check</span>
                              {isMutationPending('accept', inv.id) ? 'Đang chấp nhận...' : 'Chấp nhận'}
                            </button>
                            <button
                              type="button"
                              disabled={isMutationPending('reject', inv.id)}
                              onClick={() => handleReject(inv.id)}
                              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-hairline bg-card px-3.5 py-2 text-xs font-semibold text-status-error-text transition-colors hover:border-status-error-border hover:bg-status-error-bg disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
                              {isMutationPending('reject', inv.id) ? 'Đang từ chối...' : 'Từ chối'}
                            </button>
                          </>
                        ) : (
                          <span className="rounded-full border border-hairline bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-muted">{statusLabel(inv.status)}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
              {receivedPagination.showPagination && (
                <Pagination
                  page={receivedPagination.page}
                  pages={receivedPagination.pages}
                  total={receivedPagination.total}
                  pageSize={receivedPagination.pageSize}
                  onPage={receivedPagination.setPage}
                  onPageSizeChange={receivedPagination.setPageSize}
                  className="mt-3"
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { displayLabel } from '../../../components/ui/display-label'
import { EntitySearchSelect, type EntitySearchOption } from '../../../components/ui/EntitySearchSelect'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { AcademicWorkflowContext } from '../../../app/context'
import { httpGet } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignOrphanStudent,
  commitDepartmentStudentImport,
  exportDepartmentInterdisciplinaryRoster,
  previewDepartmentStudentImport,
  type V52StudentImportPreview,
} from '../../../services/api/external-portals.api'
import { getProjects } from '../../../services/api/projects.api'
import { listDepartmentStudents } from '../api/department-students-api'
import { withdrawProjectMember } from '../../review-gates/api/project-checklists-api'
import type { ProjectSummaryDto } from '../../../types/backend'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'

type ActiveTab = 'import' | 'orphan' | 'withdraw' | 'roster'

interface TeamRosterOption {
  userId: number
  fullName: string
  studentCode?: string | null
  email?: string | null
  isLeader?: boolean
}

export function DepartmentStudentsUnifiedPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null
  const departments = workflow?.academic?.departments ?? []
  const lockedDepartmentId = workflow?.authorization?.departmentIds?.[0] ?? departments[0]?.id ?? null
  const lockedDepartment = departments.find((d) => d.id === lockedDepartmentId) ?? departments[0] ?? null
  const allMajors = workflow?.academic?.majors ?? []
  const majors = useMemo(() => {
    if (!lockedDepartmentId) return allMajors
    const scoped = allMajors.filter((m) => !('departmentId' in m) || (m as { departmentId?: number | null }).departmentId == null || (m as { departmentId?: number | null }).departmentId === lockedDepartmentId)
    return scoped.length > 0 ? scoped : allMajors
  }, [allMajors, lockedDepartmentId])

  const [tab, setTab] = useState<ActiveTab>('import')
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([])

  // Tab 1: Student Excel Import
  const [importMajorId, setImportMajorId] = useState(majors[0]?.id ? String(majors[0].id) : '')
  const [importFile, setImportFile] = useState<File | null>(null)
  const [officialRosterReference, setOfficialRosterReference] = useState('')
  const [requireGoogleSso, setRequireGoogleSso] = useState(false)
  const [markProfilesVerified, setMarkProfilesVerified] = useState(true)
  const [upsertExisting, setUpsertExisting] = useState(false)
  const [importPreview, setImportPreview] = useState<V52StudentImportPreview | null>(null)

  // Tab 2: Orphan student assignment (EntitySearchSelect backed by /projects & /departments/me/students)
  const [selectedTeamId, setSelectedTeamId] = useState<number | string | null>(null)
  const [selectedTeamOption, setSelectedTeamOption] = useState<EntitySearchOption | null>(null)
  const [useManualTeamId, setUseManualTeamId] = useState(false)
  const [manualTeamId, setManualTeamId] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState<number | string | null>(null)
  const [selectedStudentOption, setSelectedStudentOption] = useState<EntitySearchOption | null>(null)
  const [reason, setReason] = useState('')

  // Tab 3: Withdraw member from project roster (POST /projects/:id/roster/withdraw-member)
  const [withdrawProjectId, setWithdrawProjectId] = useState<number | string | null>(null)
  const [withdrawProjectOption, setWithdrawProjectOption] = useState<EntitySearchOption | null>(null)
  const [withdrawRoster, setWithdrawRoster] = useState<TeamRosterOption[]>([])
  const [withdrawStudentId, setWithdrawStudentId] = useState<number | string | null>(null)
  const [withdrawStudentOption, setWithdrawStudentOption] = useState<EntitySearchOption | null>(null)
  const [replacementLeaderId, setReplacementLeaderId] = useState<number | string | null>(null)
  const [replacementLeaderOption, setReplacementLeaderOption] = useState<EntitySearchOption | null>(null)
  const [withdrawReason, setWithdrawReason] = useState('')

  // Tab 4: Interdisciplinary roster export (departmentId locked to current Staff department - V5-POL-03)
  const [rosterSemesterId, setRosterSemesterId] = useState(selectedSemesterId ? String(selectedSemesterId) : '')
  const rosterDepartmentId = lockedDepartmentId ? String(lockedDepartmentId) : ''
  const [rosterMajorId, setRosterMajorId] = useState('')

  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null)

  useEffect(() => {
    if (!importMajorId && majors[0]?.id) setImportMajorId(String(majors[0].id))
  }, [importMajorId, majors])

  useEffect(() => {
    if (!rosterSemesterId && selectedSemesterId) setRosterSemesterId(String(selectedSemesterId))
  }, [rosterSemesterId, selectedSemesterId])

  useEffect(() => {
    let active = true
    void Promise.resolve(getProjects({ page: 1, pageSize: 100 }))
      .then((res) => {
        if (active && Array.isArray(res?.items)) setProjects(res.items)
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  // Load team roster when a project is chosen in Withdraw tab
  useEffect(() => {
    const projectNum = Number(withdrawProjectId || 0)
    if (!projectNum) {
      setWithdrawRoster([])
      return
    }
    const controller = new AbortController()
    const matched = projects.find((p) => p.id === projectNum)
    const loadRoster = async () => {
      let teamIdToFetch = matched?.teamId ?? null
      if (!teamIdToFetch) {
        const detail = await httpGet<{ teamId?: number | null }>(`/projects/${projectNum}`, controller.signal)
        teamIdToFetch = detail?.teamId ?? null
      }
      if (!teamIdToFetch || controller.signal.aborted) return
      const team = await httpGet<{ members?: TeamRosterOption[] }>(`/teams/${teamIdToFetch}`, controller.signal)
      if (!controller.signal.aborted && Array.isArray(team?.members)) {
        setWithdrawRoster(team.members)
      }
    }
    void loadRoster().catch(() => {
      if (!controller.signal.aborted) setWithdrawRoster([])
    })
    return () => controller.abort()
  }, [projects, withdrawProjectId])

  const teamOptions = useMemo<EntitySearchOption[]>(() => {
    const byTeam = new Map<number, EntitySearchOption>()
    for (const p of projects) {
      if (!p.teamId || byTeam.has(p.teamId)) continue
      byTeam.set(p.teamId, {
        id: p.teamId,
        primaryLabel: p.teamName ? `${p.teamName} (${p.code})` : `Nhóm đồ án ${p.code}`,
        secondaryLabel: p.title,
        metaLabel: `Nhóm #${p.teamId}`,
        badgeLabel: displayLabel(p.status),
      })
    }
    return [...byTeam.values()]
  }, [projects])

  const projectOptions = useMemo<EntitySearchOption[]>(() => {
    return projects.map((p) => {
      const displayTitle = splitProjectDisplayTitle(p.title)
      return {
        id: p.id,
        primaryLabel: `${p.code} — ${displayTitle.shortTitle}`,
        secondaryLabel: [
          p.teamName ? `Nhóm: ${p.teamName}` : null,
          displayTitle.subtitle ? p.title : (!p.teamName ? `Đồ án #${p.id}` : null),
        ].filter(Boolean).join(' · '),
        badgeLabel: displayLabel(p.status),
      }
    })
  }, [projects])

  const importPreviewPager = useClientPagination(importPreview?.rows ?? [], 20)

  const loadDepartmentStudentOptions = useCallback(async (query: string, signal: AbortSignal): Promise<EntitySearchOption[]> => {
    const res = await listDepartmentStudents(
      {
        semesterId: selectedSemesterId ?? undefined,
        search: query || undefined,
        page: 1,
        pageSize: 20,
      },
      signal,
    )
    return (res?.items ?? []).map((student) => ({
      id: student.userId,
      primaryLabel: student.fullName,
      secondaryLabel: `${student.studentCode || 'Chưa có MSSV'} · ${student.email}`,
      metaLabel: student.majorCode || student.majorName || undefined,
      badgeLabel: student.teamCode ? `Nhóm ${student.teamCode}` : 'Chưa có nhóm',
    }))
  }, [selectedSemesterId])

  const withdrawMemberOptions = useMemo<EntitySearchOption[]>(() => {
    return withdrawRoster.map((m) => ({
      id: m.userId,
      primaryLabel: m.fullName,
      secondaryLabel: [m.studentCode, m.email].filter(Boolean).join(' · ') || `Thành viên #${m.userId}`,
      badgeLabel: m.isLeader ? 'Trưởng nhóm' : 'Thành viên',
    }))
  }, [withdrawRoster])

  const replacementLeaderOptions = useMemo<EntitySearchOption[]>(() => {
    return withdrawMemberOptions.filter((opt) => String(opt.id) !== String(withdrawStudentId ?? ''))
  }, [withdrawMemberOptions, withdrawStudentId])

  const effectiveTeamId = useManualTeamId ? Number(manualTeamId || 0) : Number(selectedTeamId || 0)

  async function handlePreviewImport(e: React.FormEvent) {
    e.preventDefault()
    if (!importMajorId.trim() || !importFile) {
      setMessage({ tone: 'error', text: 'Vui lòng chọn chuyên ngành và tệp Excel danh sách sinh viên.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const preview = await previewDepartmentStudentImport(importFile, Number(importMajorId), upsertExisting)
      setImportPreview(preview)
      setMessage({
        tone: preview.canCommit ? 'success' : 'error',
        text: preview.canCommit
          ? `Kiểm tra hợp lệ ${preview.rows.length} dòng cho ngành ${preview.majorName}. Bạn có thể xác nhận nhập ngay.`
          : 'Danh sách có dòng chưa hợp lệ. Vui lòng kiểm tra cột lỗi bên dưới trước khi xác nhận.',
      })
    } catch (err) {
      setImportPreview(null)
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể đọc tệp Excel danh sách sinh viên.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleCommitImport() {
    if (!importPreview || !importPreview.canCommit) return
    setBusy(true)
    setMessage(null)
    try {
      const trimmedRef = officialRosterReference.trim()
      const result = await commitDepartmentStudentImport({
        majorId: importPreview.majorId,
        rows: importPreview.rows.map((r) => r.account),
        markProfilesVerified,
        upsertExisting,
        requireGoogleSso,
        ...(trimmedRef ? { officialRosterReference: trimmedRef } : {}),
      })
      const updatedPart = result.updated ? `, cập nhật ${result.updated} hồ sơ hiện có` : ''
      setMessage({
        tone: 'success',
        text: `Đã nhập thành công ${result.created} tài khoản sinh viên mới${updatedPart}${result.profilesMarkedVerified ? ' và tự động xác minh hồ sơ học vụ' : ''}.`,
      })
      setImportPreview(null)
      setImportFile(null)
      setOfficialRosterReference('')
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể xác nhận nhập danh sách sinh viên.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAssignOrphan(e: React.FormEvent) {
    e.preventDefault()
    const studentNum = Number(selectedStudentId || 0)
    if (!effectiveTeamId || !studentNum || reason.trim().length < 5) {
      setMessage({ tone: 'error', text: 'Vui lòng chọn nhóm, chọn sinh viên và nhập lý do ghép nhóm (tối thiểu 5 ký tự).' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const res = await assignOrphanStudent(effectiveTeamId, {
        studentUserId: studentNum,
        reason: reason.trim(),
      })
      setMessage({
        tone: 'success',
        text: `Đã ghép ${selectedStudentOption?.primaryLabel ?? `sinh viên #${res.studentUserId}`} vào ${selectedTeamOption?.primaryLabel ?? `nhóm #${res.teamId}`} thành công (tổng ${res.activeMemberCount} thành viên).`,
      })
      setSelectedStudentId(null)
      setSelectedStudentOption(null)
      setReason('')
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể ghép sinh viên lẻ vào nhóm.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleWithdrawMember(e: React.FormEvent) {
    e.preventDefault()
    const projectNum = Number(withdrawProjectId || 0)
    const studentNum = Number(withdrawStudentId || 0)
    if (!projectNum || !studentNum || withdrawReason.trim().length < 5) {
      setMessage({ tone: 'error', text: 'Vui lòng chọn đồ án, sinh viên cần rút và nhập lý do tối thiểu 5 ký tự.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const replacementNum = Number(replacementLeaderId || 0)
      const res = await withdrawProjectMember(projectNum, {
        studentUserId: studentNum,
        reason: withdrawReason.trim(),
        ...(replacementNum ? { replacementLeaderUserId: replacementNum } : {}),
      })
      setMessage({
        tone: 'success',
        text: `Đã rút ${withdrawStudentOption?.primaryLabel ?? `sinh viên #${res.studentUserId}`} khỏi đồ án${res.waivedGateRequirements > 0 ? ` và tự động miễn ${res.waivedGateRequirements} hạng mục cá nhân` : ''}.`,
      })
      setWithdrawStudentId(null)
      setWithdrawStudentOption(null)
      setReplacementLeaderId(null)
      setReplacementLeaderOption(null)
      setWithdrawReason('')
      setWithdrawRoster((prev) => prev.filter((m) => m.userId !== studentNum))
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể rút thành viên khỏi đồ án.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportRoster() {
    if (!rosterSemesterId.trim()) {
      setMessage({ tone: 'error', text: 'Vui lòng chọn học kỳ cần xuất danh sách đội hình liên ngành.' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const blob = await exportDepartmentInterdisciplinaryRoster({
        semesterId: Number(rosterSemesterId),
        departmentId: rosterDepartmentId.trim() ? Number(rosterDepartmentId) : undefined,
        majorId: rosterMajorId.trim() ? Number(rosterMajorId) : undefined,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `roster-nhom-hk-${rosterSemesterId}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setMessage({ tone: 'success', text: 'Đã xuất tệp danh sách đội hình nhóm (.xlsx) thành công.' })
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể xuất danh sách đội hình nhóm.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <WorkspacePage
      className="space-y-5"
      title="Quản lý Sinh viên & Đội nhóm Khoa"
      description="Nhập danh sách sinh viên từ FAP (tự động xác minh học vụ trong phạm vi Khoa), ghép sinh viên lẻ sau hạn đăng ký, rút thành viên và xuất danh sách đội hình liên ngành."
    >
      <div className="ws-toolbar">
        <div className="ws-toolbar__segments" role="group" aria-label="Chuyển chức năng quản lý sinh viên và đội nhóm">
          <button
            type="button"
            aria-pressed={tab === 'import'}
            onClick={() => { setTab('import'); setMessage(null) }}
            className="ws-toolbar__segment"
          >
            Nhập SV từ FAP
          </button>
          <button
            type="button"
            aria-pressed={tab === 'orphan'}
            onClick={() => { setTab('orphan'); setMessage(null) }}
            className="ws-toolbar__segment"
          >
            Ghép SV lẻ sau hạn đăng ký
          </button>
          <button
            type="button"
            aria-pressed={tab === 'withdraw'}
            onClick={() => { setTab('withdraw'); setMessage(null) }}
            className="ws-toolbar__segment"
          >
            Rút thành viên đồ án
          </button>
          <button
            type="button"
            aria-pressed={tab === 'roster'}
            onClick={() => { setTab('roster'); setMessage(null) }}
            className="ws-toolbar__segment"
          >
            Danh sách Liên ngành 2 Khoa
          </button>
        </div>
      </div>

      {message && <InlineAlert tone={message.tone}>{message.text}</InlineAlert>}

      {tab === 'import' && (
        <section className="ui-tactile-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-ink">Nhập Excel Sinh viên thuộc Khoa</h2>
            <div className="flex flex-wrap items-center gap-2">
              {lockedDepartment && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3 py-1 text-xs font-semibold text-ink-soft"
                  title="Phạm vi Khoa được cố định theo phân quyền Cán bộ Khoa"
                >
                  <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">lock</span>
                  <span>{lockedDepartment.code} — {lockedDepartment.name}</span>
                </span>
              )}
              <StatusBadge tone="success" label="Phạm vi bảo mật theo Khoa" />
            </div>
          </div>
          <InlineAlert tone="info">
            <p className="font-semibold">Quyền nhập danh sách theo phạm vi Khoa</p>
            <p className="mt-1">
              Giáo vụ Khoa được phép tải lên trực tiếp tệp Excel sinh viên xuất từ FAP cho các chuyên ngành thuộc Khoa mình phụ trách. Hệ thống tự động bảo vệ dữ liệu và từ chối nếu chọn chuyên ngành thuộc Khoa khác.
            </p>
          </InlineAlert>

          <form onSubmit={handlePreviewImport} className="grid gap-4 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="grid gap-1 text-sm font-medium text-ink">
                <span>Chuyên ngành thuộc Khoa <span className="text-status-error-text" aria-hidden="true">*</span></span>
                {majors.length > 0 ? (
                  <select
                    value={importMajorId}
                    onChange={(e) => setImportMajorId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    required
                  >
                    <option value="">— Chọn chuyên ngành —</option>
                    {majors.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.code} — {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="number"
                    min={1}
                    value={importMajorId}
                    onChange={(e) => setImportMajorId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="Nhập mã chuyên ngành"
                    required
                  />
                )}
              </label>

              <label className="grid gap-1 text-sm font-medium text-ink">
                <span>Tệp Excel danh sách SV (.xlsx) <span className="text-status-error-text" aria-hidden="true">*</span></span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-sm"
                  required
                />
              </label>
            </div>

            <label className="grid gap-1 text-sm font-medium text-ink">
              Mã danh sách / Số công văn gốc từ FAP (tùy chọn)
              <input
                type="text"
                maxLength={120}
                value={officialRosterReference}
                onChange={(e) => setOfficialRosterReference(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: FAP-FA26-SE-001"
              />
            </label>

            <div className="flex flex-wrap gap-5 text-sm text-ink">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markProfilesVerified}
                  onChange={(e) => setMarkProfilesVerified(e.target.checked)}
                />
                Tự động xác minh hồ sơ học vụ sau khi nhập
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={upsertExisting}
                  onChange={(e) => setUpsertExisting(e.target.checked)}
                />
                Cập nhật hồ sơ nếu sinh viên đã tồn tại
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGoogleSso}
                  onChange={(e) => setRequireGoogleSso(e.target.checked)}
                />
                Bắt buộc đăng nhập Google SSO
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 rounded-lg border border-primary px-4 text-sm font-semibold text-primary disabled:opacity-50"
              >
                {busy ? 'Đang kiểm tra…' : 'Kiểm tra danh sách trước khi nhập'}
              </button>
              {importPreview?.canCommit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCommitImport()}
                  className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Xác nhận nhập ({importPreview.rows.length} sinh viên)
                </button>
              )}
            </div>
          </form>

          {importPreview && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-ink">
                Xem trước: {importPreview.departmentName} · {importPreview.majorName} ({importPreview.rows.length} dòng)
              </p>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Dòng</TableHeaderCell>
                    <TableHeaderCell>MSSV</TableHeaderCell>
                    <TableHeaderCell>Họ tên</TableHeaderCell>
                    <TableHeaderCell>Email</TableHeaderCell>
                    <TableHeaderCell>Trạng thái kiểm tra</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {importPreviewPager.paginatedItems.map((r) => (
                    <TableRow key={r.account.rowNumber}>
                      <TableCell>{r.account.rowNumber}</TableCell>
                      <TableCell>{r.account.studentCode}</TableCell>
                      <TableCell>{r.account.fullName}</TableCell>
                      <TableCell>{r.account.email}</TableCell>
                      <TableCell>
                        {r.errors.length === 0 ? (
                          <StatusBadge tone="success" label="Hợp lệ" />
                        ) : (
                          <span className="text-xs text-status-error-text">{r.errors.join('; ')}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {importPreviewPager.showPagination && (
                <Pagination
                  page={importPreviewPager.page}
                  pages={importPreviewPager.pages}
                  total={importPreviewPager.total}
                  pageSize={importPreviewPager.pageSize}
                  onPage={importPreviewPager.setPage}
                  onPageSizeChange={importPreviewPager.setPageSize}
                />
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'orphan' && (
        <section className="ui-tactile-card p-6 space-y-4">
          <h2 className="font-heading text-base font-bold text-ink">Ghép sinh viên lẻ sau hạn đăng ký</h2>
          <p className="text-sm text-ink-muted">
            Cho phép Khoa ghép sinh viên đã được xác minh học vụ vào nhóm chưa nộp đề cương sau khi cửa sổ đăng ký đóng. Mọi thao tác đều được ghi nhật ký kiểm toán.
          </p>
          <form onSubmit={handleAssignOrphan} className="grid gap-4 max-w-xl">
            <div className="space-y-2">
              {!useManualTeamId ? (
                <EntitySearchSelect
                  label="Nhóm đồ án tiếp nhận"
                  required
                  value={selectedTeamId}
                  selectedOption={selectedTeamOption}
                  options={teamOptions}
                  onChange={(val, opt) => {
                    setSelectedTeamId(val)
                    setSelectedTeamOption(opt)
                  }}
                  placeholder="Tìm theo tên nhóm hoặc mã đồ án…"
                  emptyText="Không tìm thấy nhóm có đồ án trong phạm vi Khoa."
                />
              ) : (
                <label className="grid gap-1 text-sm font-medium text-ink">
                  <span>Mã số nhóm chưa tạo đề tài <span className="text-status-error-text" aria-hidden="true">*</span></span>
                  <input
                    type="number"
                    min={1}
                    value={manualTeamId}
                    onChange={(e) => setManualTeamId(e.target.value)}
                    className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                    placeholder="Nhập mã số nhóm"
                    required
                  />
                </label>
              )}
              <button
                type="button"
                onClick={() => setUseManualTeamId((prev) => !prev)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {useManualTeamId
                  ? '← Quay lại tìm nhóm từ danh sách đồ án của Khoa'
                  : 'Nhóm chưa có hồ sơ đề tài? Nhập mã nhóm thủ công'}
              </button>
            </div>

            <EntitySearchSelect
              label="Sinh viên cần ghép nhóm"
              required
              value={selectedStudentId}
              selectedOption={selectedStudentOption}
              loadOptions={loadDepartmentStudentOptions}
              onChange={(val, opt) => {
                setSelectedStudentId(val)
                setSelectedStudentOption(opt)
              }}
              placeholder="Tìm sinh viên theo họ tên, MSSV hoặc email…"
              emptyText="Không tìm thấy sinh viên trong danh sách Khoa."
            />

            <label className="grid gap-1 text-sm font-medium text-ink">
              <span>Lý do ghép nhóm (bắt buộc) <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-20 rounded-lg border border-hairline bg-canvas p-3 text-sm"
                placeholder="Nhập quyết định hoặc lý do ghép sinh viên lẻ sau hạn đăng ký..."
                required
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang xử lý…' : 'Ghép sinh viên vào nhóm'}
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === 'withdraw' && (
        <section className="ui-tactile-card p-6 space-y-4">
          <h2 className="font-heading text-base font-bold text-ink">Rút thành viên khỏi đồ án (Bảo lưu / Thôi học)</h2>
          <p className="text-sm text-ink-muted">
            Gỡ sinh viên khỏi đội hình đồ án đang hoạt động, tự động miễn các hạng mục nộp cá nhân chưa hoàn tất và chuyển quyền Trưởng nhóm nếu cần.
          </p>
          <form onSubmit={handleWithdrawMember} className="grid gap-4 max-w-xl">
            <EntitySearchSelect
              label="Đồ án cần rút thành viên"
              required
              value={withdrawProjectId}
              selectedOption={withdrawProjectOption}
              options={projectOptions}
              onChange={(val, opt) => {
                setWithdrawProjectId(val)
                setWithdrawProjectOption(opt)
                setWithdrawStudentId(null)
                setWithdrawStudentOption(null)
                setReplacementLeaderId(null)
                setReplacementLeaderOption(null)
              }}
              placeholder="Tìm đồ án theo mã hoặc tên đề tài…"
              emptyText="Không tìm thấy đồ án thuộc phạm vi Khoa."
            />

            <EntitySearchSelect
              label="Sinh viên rút khỏi đồ án"
              required
              value={withdrawStudentId}
              selectedOption={withdrawStudentOption}
              options={withdrawMemberOptions.length > 0 ? withdrawMemberOptions : undefined}
              loadOptions={withdrawMemberOptions.length > 0 ? undefined : loadDepartmentStudentOptions}
              onChange={(val, opt) => {
                setWithdrawStudentId(val)
                setWithdrawStudentOption(opt)
              }}
              placeholder={withdrawMemberOptions.length > 0 ? 'Chọn thành viên trong đội hình nhóm…' : 'Tìm sinh viên theo tên, MSSV hoặc email…'}
              emptyText="Không tìm thấy sinh viên phù hợp."
            />

            <EntitySearchSelect
              label="Trưởng nhóm thay thế (chỉ chọn khi người rút là Trưởng nhóm)"
              value={replacementLeaderId}
              selectedOption={replacementLeaderOption}
              options={replacementLeaderOptions.length > 0 ? replacementLeaderOptions : undefined}
              loadOptions={replacementLeaderOptions.length > 0 ? undefined : loadDepartmentStudentOptions}
              onChange={(val, opt) => {
                setReplacementLeaderId(val)
                setReplacementLeaderOption(opt)
              }}
              placeholder="Tùy chọn — chọn thành viên nhận vai trò Trưởng nhóm mới…"
              emptyText="Không còn thành viên nào khác để thay thế."
            />

            <label className="grid gap-1 text-sm font-medium text-ink">
              <span>Lý do rút thành viên (bắt buộc) <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <textarea
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                className="min-h-20 rounded-lg border border-hairline bg-canvas p-3 text-sm"
                placeholder="VD: Sinh viên có quyết định bảo lưu học kỳ FA26 số QĐ-123..."
                required
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-status-error-text px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Đang xử lý…' : 'Xác nhận rút thành viên'}
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === 'roster' && (
        <section className="ui-tactile-card p-6 space-y-4">
          <h2 className="font-heading text-base font-bold text-ink">Danh sách đội hình Liên ngành 2 Khoa (CNTT × Marketing)</h2>
          <p className="text-sm text-ink-muted">
            Cả Khoa Chủ trì và Khoa Phối hợp đều xem được đầy đủ đội hình thành viên 2 ngành và xuất tệp danh sách nhóm. Tệp chuyên môn của ngành khác vẫn được bảo vệ theo phạm vi truy cập của từng Khoa.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Học kỳ
              {semesters.length > 0 ? (
                <select
                  value={rosterSemesterId}
                  onChange={(e) => setRosterSemesterId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="">— Chọn học kỳ —</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  value={rosterSemesterId}
                  onChange={(e) => setRosterSemesterId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                  placeholder="Nhập mã số học kỳ"
                />
              )}
            </label>

            {lockedDepartment && (
              <div className="grid gap-1 text-sm font-medium text-ink">
                <span>Phạm vi Khoa (cố định)</span>
                <div
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-hairline bg-canvas px-3 text-sm font-semibold text-ink-soft"
                  title="Phạm vi Khoa được khóa theo phân quyền Cán bộ Khoa hiện tại"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">lock</span>
                  <span>{lockedDepartment.code} — {lockedDepartment.name}</span>
                </div>
              </div>
            )}

            {majors.length > 0 && (
              <label className="grid gap-1 text-sm font-medium text-ink">
                Chuyên ngành (tùy chọn)
                <select
                  value={rosterMajorId}
                  onChange={(e) => setRosterMajorId(e.target.value)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                >
                  <option value="">Tất cả chuyên ngành</option>
                  {majors.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              disabled={busy || !rosterSemesterId.trim()}
              onClick={() => void handleExportRoster()}
              className="min-h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Đang xuất…' : 'Xuất danh sách nhóm (.xlsx)'}
            </button>
          </div>
        </section>
      )}
    </WorkspacePage>
  )
}

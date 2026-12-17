import { useContext, useEffect, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { AcademicWorkflowContext } from '../../../app/context'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import {
  assignOrphanStudent,
  commitDepartmentStudentImport,
  exportDepartmentInterdisciplinaryRoster,
  previewDepartmentStudentImport,
  type V52StudentImportPreview,
} from '../../../services/api/external-portals.api'

type ActiveTab = 'import' | 'orphan' | 'roster'

export function DepartmentStudentsUnifiedPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const semesters = workflow?.academic?.currentSemesters ?? []
  const selectedSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? null
  const departments = workflow?.academic?.departments ?? []
  const lockedDepartmentId = workflow?.authorization?.departmentIds?.[0] ?? departments[0]?.id ?? null
  const lockedDepartment = departments.find((d) => d.id === lockedDepartmentId) ?? departments[0] ?? null
  const majors = workflow?.academic?.majors ?? []

  const [tab, setTab] = useState<ActiveTab>('import')

  // Tab 1: Student Excel Import
  const [importMajorId, setImportMajorId] = useState(majors[0]?.id ? String(majors[0].id) : '')
  const [importFile, setImportFile] = useState<File | null>(null)
  const [markProfilesVerified, setMarkProfilesVerified] = useState(true)
  const [upsertExisting, setUpsertExisting] = useState(false)
  const [importPreview, setImportPreview] = useState<V52StudentImportPreview | null>(null)

  // Tab 2: Orphan student assignment
  const [teamId, setTeamId] = useState('')
  const [studentUserId, setStudentUserId] = useState('')
  const [reason, setReason] = useState('')

  // Tab 3: Interdisciplinary roster export (departmentId locked to current Staff department)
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
      const result = await commitDepartmentStudentImport({
        majorId: importPreview.majorId,
        rows: importPreview.rows.map((r) => r.account),
        markProfilesVerified,
        upsertExisting,
      })
      const updatedPart = result.updated ? `, cập nhật ${result.updated} hồ sơ hiện có` : ''
      setMessage({
        tone: 'success',
        text: `Đã nhập thành công ${result.created} tài khoản sinh viên mới${updatedPart}${result.profilesMarkedVerified ? ' và tự động xác minh hồ sơ học vụ' : ''}.`,
      })
      setImportPreview(null)
      setImportFile(null)
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể xác nhận nhập danh sách sinh viên.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleAssignOrphan(e: React.FormEvent) {
    e.preventDefault()
    if (!teamId.trim() || !studentUserId.trim() || reason.trim().length < 5) {
      setMessage({ tone: 'error', text: 'Vui lòng nhập mã nhóm, mã sinh viên và lý do ghép nhóm (tối thiểu 5 ký tự).' })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const res = await assignOrphanStudent(Number(teamId), {
        studentUserId: Number(studentUserId),
        reason: reason.trim(),
      })
      setMessage({
        tone: 'success',
        text: `Đã ghép sinh viên #${res.studentUserId} vào nhóm #${res.teamId} thành công (tổng ${res.activeMemberCount} thành viên).`,
      })
      setStudentUserId('')
      setReason('')
    } catch (err) {
      setMessage({ tone: 'error', text: humanizeHttpError(err, 'Không thể ghép sinh viên lẻ vào nhóm.') })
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
      eyebrow="AI-PMS V5.2 · Học vụ Khoa"
      description="Nhập danh sách sinh viên từ FAP (tự động xác minh học vụ trong phạm vi Khoa), ghép sinh viên lẻ sau hạn đăng ký và xuất danh sách đội hình liên ngành."
    >
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        <button
          type="button"
          onClick={() => { setTab('import'); setMessage(null) }}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'import' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Nhập SV từ FAP
        </button>
        <button
          type="button"
          onClick={() => { setTab('orphan'); setMessage(null) }}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'orphan' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Ghép SV lẻ sau hạn N1
        </button>
        <button
          type="button"
          onClick={() => { setTab('roster'); setMessage(null) }}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${tab === 'roster' ? 'bg-primary text-white' : 'border border-hairline bg-card text-ink'}`}
        >
          Danh sách Liên ngành 2 Khoa
        </button>
      </div>

      {message && <InlineAlert tone={message.tone}>{message.text}</InlineAlert>}

      {tab === 'import' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Nhập Excel Sinh viên thuộc Khoa</h2>
            <StatusBadge tone="success" label="Phạm vi bảo mật theo Khoa" />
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
                Chuyên ngành thuộc Khoa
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
                Tệp Excel danh sách SV (.xlsx)
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                  className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-sm"
                  required
                />
              </label>
            </div>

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
                  {importPreview.rows.map((r) => (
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
            </div>
          )}
        </section>
      )}

      {tab === 'orphan' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <h2 className="text-base font-bold text-ink">Ghép Sinh viên lẻ sau hạn đăng ký (N1)</h2>
          <p className="text-sm text-ink-muted">
            Cho phép Khoa ghép sinh viên đã được xác minh học vụ vào nhóm chưa nộp đề cương sau khi cửa sổ đăng ký đóng. Mọi thao tác đều được ghi nhật ký kiểm toán.
          </p>
          <form onSubmit={handleAssignOrphan} className="grid gap-4 max-w-xl">
            <label className="grid gap-1 text-sm font-medium text-ink">
              Mã số nhóm
              <input
                type="number"
                min={1}
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 110028"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Mã người dùng sinh viên
              <input
                type="number"
                min={1}
                value={studentUserId}
                onChange={(e) => setStudentUserId(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-sm"
                placeholder="VD: 130080"
                required
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-ink">
              Lý do ghép nhóm (bắt buộc)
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

      {tab === 'roster' && (
        <section className="rounded-xl border border-hairline bg-card p-6 space-y-4">
          <h2 className="text-base font-bold text-ink">Danh sách đội hình Liên ngành 2 Khoa (CNTT × Marketing)</h2>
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

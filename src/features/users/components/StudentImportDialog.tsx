import { useContext, useEffect, useRef, useState } from 'react'
import { AcademicWorkflowContext } from '../../../app/context'
import { todayVnIso } from '../../../components/ui/format'
import { ImportDialog } from '../../../components/ui/ImportDialog'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { TableCell } from '../../../components/ui/Table'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { AcademicScopeFields } from '../../academic/components/AcademicScopeFields'
import { useAuthSession } from '../../auth/context/useAuthSession'
import { getWorkspaceRole } from '../../auth/utils/role-access'
import { commitStudentImport, previewStudentImport, type StudentImportedCredential, type StudentImportPreview } from '../api/student-import-api'
import './curriculum-import.css'

const errors: Record<string, string> = {
  STUDENT_CODE_INVALID: 'MSSV thiếu hoặc không hợp lệ (tối đa 50 ký tự).', FULL_NAME_INVALID: 'Họ tên thiếu hoặc không hợp lệ (tối đa 255 ký tự).',
  EMAIL_INVALID: 'Email không hợp lệ.', PHONE_INVALID: 'SĐT không hợp lệ (tối đa 30 ký tự).', CURRICULUM_CODE_INVALID: 'Khung không hợp lệ (tối đa 100 ký tự).',
  CLASS_CODE_INVALID: 'Lớp hành chính không hợp lệ (tối đa 50 ký tự).', SPECIALIZATION_NOT_FOUND: 'Chuyên ngành hẹp không thuộc phạm vi Khoa/Ngành đã chọn.',
  DUPLICATE_EMAIL: 'Email trùng trong tệp.', DUPLICATE_STUDENT_CODE: 'MSSV trùng trong tệp.', EMAIL_ALREADY_EXISTS: 'Email đã có tài khoản.', STUDENT_CODE_ALREADY_EXISTS: 'MSSV đã có tài khoản.',
  IMPORT_ACTIVE_MAJOR_REQUIRED: 'Chọn chuyên ngành đang hoạt động.', IMPORT_HEADERS_REQUIRE_MSSV_NAME_EMAIL: 'Dòng đầu phải có MSSV, Họ tên, Email và không trùng tên cột.',
  IMPORT_FILE_INVALID: 'Không đọc được tệp. Kiểm tra định dạng CSV UTF-8 hoặc XLSX.', IMPORT_NO_DATA: 'Tệp chưa có dòng dữ liệu.',
  IMPORT_FILE_SIZE_INVALID: 'Tệp phải có dữ liệu và không quá 5 MB.', IMPORT_REQUIRES_1_TO_500_ROWS: 'Tệp cần có từ 1 đến 500 sinh viên.',
  IMPORT_LIMIT_EXCEEDED: 'Tệp vượt giới hạn 500 dòng hoặc 64 cột.', IMPORT_REQUIRES_ONE_WORKSHEET: 'Excel cần đúng một trang tính.',
  IMPORT_FORMULAS_NOT_ALLOWED: 'Tệp không được chứa công thức Excel.', IMPORT_WORKBOOK_UNSUPPORTED: 'Không hỗ trợ macro hoặc liên kết workbook ngoài.',
  IMPORT_FORMAT_REQUIRED_XLSX_OR_CSV: 'Chỉ hỗ trợ CSV hoặc XLSX.',
}
function errorMessage(reason: unknown, saving: boolean) {
  const fallback = saving
    ? 'Chưa xác nhận được kết quả tạo tài khoản. Hãy xem trước lại để đối chiếu dữ liệu trước khi gửi tiếp.'
    : 'Không đọc được tệp từ máy chủ. Vui lòng thử lại.'
  if (reason instanceof HttpError) {
    if (reason.status === 413) return 'Tệp quá lớn. Giới hạn 5 MB.'
    if (reason.status === 400) {
      const details = (reason.problem as { errors?: unknown } | undefined)?.errors
      const codes = details && typeof details === 'object' ? Object.values(details).flat().filter((code): code is string => typeof code === 'string') : []
      if (codes.length > 0) return codes.map(code => errors[code] ?? code).join(' ')
    }
  }
  return humanizeHttpError(reason, fallback)
}

export function StudentImportDialog({
  onClose,
  onImported,
  lockedDepartmentId,
}: {
  onClose: () => void
  onImported: () => void
  lockedDepartmentId?: number | null
}) {
  const { session } = useAuthSession()
  const workflow = useContext(AcademicWorkflowContext)
  const workspaceRole = getWorkspaceRole(session?.user)
  const isAdmin = workspaceRole === 'admin'
  const isDepartmentStaff = workspaceRole === 'department'
  const canImport = isAdmin || isDepartmentStaff
  const authorizedDeptIds = (workflow?.authorization?.departmentIds ?? []).filter(
    (id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
  )
  const singleAcademicDeptId = workflow?.academic?.departments?.length === 1
    ? workflow.academic.departments[0].id
    : null
  const userDepartmentId = (session?.user as { departmentId?: number | null } | undefined)?.departmentId ?? null
  const rawStaffDepartmentId = isDepartmentStaff
    ? (lockedDepartmentId
      ?? authorizedDeptIds[0]
      ?? (userDepartmentId && userDepartmentId > 0 ? userDepartmentId : null)
      ?? singleAcademicDeptId)
    : null
  const staffDepartmentId = rawStaffDepartmentId != null && rawStaffDepartmentId > 0 ? rawStaffDepartmentId : null
  const lockedDeptStr = staffDepartmentId != null ? String(staffDepartmentId) : ''
  const staffScopeMissing = isDepartmentStaff && !lockedDeptStr
  const [scope, setScope] = useState({ departmentId: lockedDeptStr, majorId: '' })
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<StudentImportPreview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState<'preview' | 'commit' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<number | null>(null)
  const [requireGoogleSso, setRequireGoogleSso] = useState(false)
  const [officialRosterReference, setOfficialRosterReference] = useState('')
  const [credentials, setCredentials] = useState<StudentImportedCredential[] | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => { request.current?.abort() }, [])
  useEffect(() => {
    if (isDepartmentStaff) {
      setScope(prev => (prev.departmentId === lockedDeptStr ? prev : { departmentId: lockedDeptStr, majorId: '' }))
    }
  }, [isDepartmentStaff, lockedDeptStr])
  const effectiveDepartmentId = isDepartmentStaff ? lockedDeptStr : scope.departmentId
  function resetPreview() { setPreview(null); setConfirmed(false); setError(null); setCreated(null); setCredentials(null) }
  function downloadCredentialsCsv(rows: StudentImportedCredential[]) {
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [
      ['MSSV', 'Họ tên', 'Email', 'Mật khẩu ban đầu'].map(escape).join(','),
      ...rows.map(r => [r.studentCode, r.fullName, r.email, r.initialPassword].map(escape).join(',')),
    ]
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `student-initial-credentials-${todayVnIso()}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  function chooseFile(next: File | null) {
    resetPreview(); setFile(null)
    if (!next) return
    if (!/\.(csv|xlsx)$/i.test(next.name)) { setError('Chọn tệp CSV hoặc XLSX.'); return }
    if (!next.size || next.size > 5 * 1024 * 1024) { setError('Tệp phải có dữ liệu và không quá 5 MB.'); return }
    setFile(next)
  }
  const canCommit = !!preview?.canCommit && preview.majorId === Number(scope.majorId)
    && preview.rows.length > 0 && preview.rows.length <= 500 && preview.rows.every(row => row.errors.length === 0)

  async function run(action: 'preview' | 'commit') {
    if (request.current || !session || !canImport || staffScopeMissing || !file || !scope.majorId || (action === 'commit' && (!canCommit || !confirmed))) return
    const controller = new AbortController(); request.current = controller
    setPending(action); setError(null); setCreated(null); setConfirmed(false)
    if (action === 'preview') setPreview(null)
    try {
      if (action === 'preview') {
        const data = await previewStudentImport(file, Number(scope.majorId), session.accessToken, controller.signal)
        if (!controller.signal.aborted) setPreview(data)
      } else {
        const trimmedRef = officialRosterReference.trim()
        const data = await commitStudentImport(
          preview!.majorId,
          preview!.rows.map(row => row.account),
          session.accessToken,
          controller.signal,
          {
            requireGoogleSso,
            markProfilesVerified: true,
            ...(trimmedRef ? { officialRosterReference: trimmedRef } : {}),
          },
        )
        if (!controller.signal.aborted) {
          setPreview(null)
          setCreated(data.created)
          setCredentials(data.initialCredentials ?? null)
          onImported()
        }
      }
    } catch (reason) {
      if (!controller.signal.aborted) { setError(errorMessage(reason, action === 'commit')); setPreview(null) }
    } finally {
      if (!controller.signal.aborted) { request.current = null; setPending(null) }
    }
  }

  return <ImportDialog<StudentImportPreview['rows'][number]> title="Nhập tài khoản sinh viên từ Excel"
    description="Tạo tài khoản hàng loạt. Mặc định hỗ trợ đăng nhập Email + Mật khẩu ban đầu (và có thể liên kết Google SSO)."
    onClose={onClose} authorized={canImport && !!session} unauthorizedMessage="Chỉ Admin hoặc Cán bộ Khoa/Bộ môn được nhập tài khoản sinh viên."
    busy={!!pending} notice={<><p>Bắt buộc: <strong>MSSV, Họ tên, Email</strong>. Tùy chọn: SĐT, Khung, Lớp, Chuyên ngành hẹp. Tối đa 500 sinh viên, 5 MB; hỗ trợ Excel (XLSX một trang tính) hoặc CSV UTF-8.</p><p>Mỗi lô thuộc một chuyên ngành. Ở chế độ mặc định, hệ thống sinh mật khẩu ban đầu (yêu cầu đổi lần đầu) và cung cấp nút tải CSV bàn giao 1 lần.</p></>}
    templateHref="/templates/student-accounts-import.xlsx" templateLabel="Tải mẫu Excel (.xlsx)" fileLabel="File danh sách sinh viên" file={file}
    accept=".xlsx,.csv" limits="5 MB · 500 dòng" onFileChange={chooseFile}
    beforeFile={
      <div className="space-y-3">
        <AcademicScopeFields
          departmentId={effectiveDepartmentId}
          majorId={scope.majorId}
          lockDepartment={isDepartmentStaff}
          disabled={!!pending || staffScopeMissing}
          onChange={next => {
            if (staffScopeMissing) return
            const safeDepartmentId = isDepartmentStaff ? lockedDeptStr : next.departmentId
            setScope({ departmentId: safeDepartmentId, majorId: next.majorId })
            resetPreview()
          }}
        />
        {isDepartmentStaff && lockedDeptStr && (
          <p className="text-xs text-ink-muted">
            Phạm vi Bộ môn được cố định theo đơn vị bạn phụ trách (V5-POL-03).
          </p>
        )}
        {staffScopeMissing && (
          <p role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
            Chưa xác định được phạm vi Khoa/Bộ môn được phân quyền cho tài khoản này nên chưa thể nhập danh sách sinh viên (V5-POL-03). Vui lòng liên hệ quản trị viên.
          </p>
        )}
        <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-2.5 text-sm">
          <label className="grid gap-1 text-xs font-semibold text-ink">
            <span>Mã danh sách / Số công văn gốc từ FAP (tùy chọn)</span>
            <input
              type="text"
              value={officialRosterReference}
              disabled={!!pending}
              maxLength={120}
              onChange={e => setOfficialRosterReference(e.target.value)}
              placeholder="VD: FAP-FA26-SE-001"
              className="min-h-9 rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink"
            />
          </label>
          <label className="flex items-start gap-2 text-ink">
            <input type="checkbox" checked={requireGoogleSso} disabled={!!pending} onChange={e => setRequireGoogleSso(e.target.checked)} />
            <span>Bắt buộc đăng nhập Google SSO (khóa đăng nhập bằng mật khẩu)</span>
          </label>
          <p className="text-xs text-ink-muted">
            Tài khoản sinh viên sau khi nhập sẽ được <strong>tự động xác thực hồ sơ học vụ (Đã xác minh)</strong> và sẵn sàng tham gia nhóm đồ án ngay.
          </p>
        </div>
        {credentials && credentials.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-success-border bg-status-success-bg p-3 text-sm">
            <span className="text-status-success-text font-medium">
              Đã tạo {credentials.length} mật khẩu ban đầu (chỉ hiển thị 1 lần, không lưu dạng văn bản thuần).
            </span>
            <button
              type="button"
              onClick={() => downloadCredentialsCsv(credentials)}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
            >
              Tải CSV mật khẩu ban đầu
            </button>
          </div>
        )}
      </div>
    }
    previewButtonLabel="Xem trước danh sách" previewDisabled={!file || !scope.majorId || staffScopeMissing}
    onPreview={() => void run('preview')} error={error}
    success={created === null ? null : requireGoogleSso
      ? `Đã tạo và tự động xác thực ${created} tài khoản sinh viên (chế độ Google SSO).`
      : `Đã tạo và tự động xác thực ${created} tài khoản sinh viên (chế độ Mật khẩu ban đầu). Hãy tải file CSV mật khẩu ban đầu trước khi đóng hộp thoại.`}
    preview={preview && { rows: preview.rows, label: 'Danh sách tài khoản sẽ tạo', regionLabel: 'Chi tiết sinh viên nhập',
      columns: ['Dòng / MSSV', 'Họ tên / Email', 'SĐT / Khung / Lớp', 'Kết quả'],
      getKey: row => row.account.rowNumber, getStatus: row => row.errors.length ? 'error' : 'valid',
      renderRow: ({ account, errors: rowErrors }) => <>
        <TableCell label="Dòng / MSSV">{account.rowNumber}<br /><strong>{account.studentCode || 'Thiếu MSSV'}</strong></TableCell>
        <TableCell label="Họ tên / Email">{account.fullName}<br />{account.email}</TableCell>
        <TableCell label="SĐT / Khung / Lớp">{account.phone || '—'}<br />{account.curriculumCode || '—'}{account.classCode ? ` · Lớp ${account.classCode}` : ''}{account.specializationCode ? ` · ${account.specializationCode}` : ''}</TableCell>
        <TableCell label="Kết quả">{rowErrors.length ? rowErrors.map((code, index) => <p key={index} className="text-status-error-text">{errors[code] ?? code}</p>) : <StatusBadge tone="success" label="Sẽ tạo mới" />}</TableCell>
      </>, validLabel: 'sẽ tạo mới', warningLabel: 'sẽ cập nhật', canCommit, commitCount: preview.rows.length,
      confirmationLabel: `Tôi đã kiểm tra và xác nhận tạo ${preview.rows.length} tài khoản sinh viên (${requireGoogleSso ? 'Google SSO' : 'Mật khẩu ban đầu'}, tự động xác thực).`,
      invalidMessage: 'Chưa thể tạo tài khoản. Sửa các dòng lỗi rồi chọn lại file; tài khoản đã tồn tại sẽ không bị ghi đè.',
      extra: <p><strong>{preview.departmentName} · {preview.majorName}</strong></p> }}
    confirmed={confirmed} onConfirmedChange={setConfirmed} onCommit={() => void run('commit')}
    commitLabel="Tạo tài khoản sinh viên" commitAccessibleName="Tạo tài khoản sinh viên" commitBusyLabel="Đang tạo…" commitIcon="person_add" />
}

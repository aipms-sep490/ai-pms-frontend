import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AcademicWorkflowContext, type AcademicWorkflowContextValue } from '../../../app/context'
import { HttpError } from '../../../services/http/http-client'

const mocks = vi.hoisted(() => ({ previewStudentImport: vi.fn(), commitStudentImport: vi.fn(), useAuthSession: vi.fn() }))
vi.mock('../api/student-import-api', () => mocks)
vi.mock('../../auth/context/useAuthSession', () => ({ useAuthSession: mocks.useAuthSession }))
vi.mock('../../academic/components/AcademicScopeFields', () => ({
  AcademicScopeFields: ({
    departmentId,
    majorId,
    lockDepartment,
    onChange,
    disabled,
  }: {
    departmentId: string
    majorId: string
    lockDepartment?: boolean
    disabled: boolean
    onChange: (scope: { departmentId: string; majorId: string }) => void
  }) => (
    <div>
      <label>
        Bộ môn
        <select
          value={departmentId}
          disabled={disabled || Boolean(lockDepartment)}
          onChange={event => onChange({ departmentId: event.target.value, majorId: '' })}
        >
          <option value="">Chọn bộ môn</option>
          <option value="2">IT</option>
          <option value="5">MKT</option>
        </select>
      </label>
      <label>
        Chuyên ngành
        <select
          value={majorId}
          disabled={disabled}
          onChange={event => onChange({ departmentId: departmentId || '2', majorId: event.target.value })}
        >
          <option value="">Chọn</option>
          <option value="7">SE</option>
          <option value="8">IS</option>
        </select>
      </label>
    </div>
  ),
}))
import { StudentImportDialog } from './StudentImportDialog'

const account = { rowNumber: 2, studentCode: 'DE0001', fullName: 'Nguyễn An', email: 'an@gmail.com', phone: '0123456789', curriculumCode: 'BIT_SE' }
const file = new File(['MSSV,Ho ten,Email\nDE0001,Nguyen An,an@gmail.com'], 'students.csv')
const selectScope = (id = '7') => fireEvent.change(screen.getByLabelText('Chuyên ngành'), { target: { value: id } })
const chooseFile = (value = file) => fireEvent.change(screen.getByLabelText('File danh sách sinh viên'), { target: { files: [value] } })
const createButton = () => screen.getByRole('button', { name: 'Tạo tài khoản sinh viên' }) as HTMLButtonElement
async function preview() { selectScope(); chooseFile(); fireEvent.click(screen.getByRole('button', { name: 'Xem trước danh sách' })); await screen.findByRole('region', { name: 'Danh sách tài khoản sẽ tạo' }) }
beforeEach(() => {
  mocks.useAuthSession.mockReturnValue({ session: { accessToken: 'token', user: { roles: ['ADMIN'] } } })
  mocks.previewStudentImport.mockResolvedValue({ majorId: 7, majorName: 'SE', departmentName: 'IT', canCommit: true, rows: [{ account, errors: [] }] })
  mocks.commitStudentImport.mockResolvedValue({ created: 1 })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('requires scope, preview and confirmation before creating Google student accounts', async () => {
  const refresh = vi.fn(); render(<StudentImportDialog onClose={vi.fn()} onImported={refresh} />)
  chooseFile(); expect((screen.getByRole('button', { name: 'Xem trước danh sách' }) as HTMLButtonElement).disabled).toBe(true)
  await preview()
  expect(mocks.previewStudentImport).toHaveBeenCalledWith(file, 7, 'token', expect.any(AbortSignal))
  expect(screen.getByText(/an@gmail.com/)).toBeTruthy(); expect(createButton().disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ })); fireEvent.click(createButton())
  await screen.findByText(/Đã tạo và tự động xác thực 1 tài khoản/)
  expect(mocks.commitStudentImport).toHaveBeenCalledWith(
    7,
    [account],
    'token',
    expect.any(AbortSignal),
    { requireGoogleSso: false, markProfilesVerified: true },
  )
  expect(refresh).toHaveBeenCalledOnce(); expect(createButton().disabled).toBe(true)
})

it.each(['scope', 'file'])('invalidates the confirmed preview when changing %s', async field => {
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />); await preview()
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }))
  if (field === 'scope') selectScope('8'); else chooseFile(new File(['data'], 'new.xlsx'))
  expect(createButton().disabled).toBe(true); expect(screen.queryByRole('region', { name: 'Danh sách tài khoản sẽ tạo' })).toBeNull()
})

it('blocks the entire batch on duplicate and existing-account errors', async () => {
  mocks.previewStudentImport.mockResolvedValue({ majorId: 7, majorName: 'SE', departmentName: 'IT', canCommit: false, rows: [{ account, errors: ['EMAIL_ALREADY_EXISTS', 'DUPLICATE_STUDENT_CODE'] }] })
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />); await preview()
  expect(screen.getByText('Email đã có tài khoản.')).toBeTruthy(); expect(createButton().disabled).toBe(true)
  expect(mocks.commitStudentImport).not.toHaveBeenCalled()
})

it.each([409, 500])('requires another preview after uncertain/conflicting commit %s', async status => {
  mocks.commitStudentImport.mockRejectedValue(new HttpError('Failed', status))
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />); await preview()
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ })); fireEvent.click(createButton())
  await screen.findByRole('alert'); expect(createButton().disabled).toBe(true)
  expect(mocks.commitStudentImport).toHaveBeenCalledOnce()
  expect(screen.queryByRole('region', { name: 'Danh sách tài khoản sẽ tạo' })).toBeNull()
})

it('locks duplicate clicks during commit', async () => {
  let resolve!: (value: { created: number }) => void
  mocks.commitStudentImport.mockReturnValue(new Promise(done => { resolve = done }))
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />); await preview()
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }))
  const button = createButton(); fireEvent.click(button); fireEvent.click(button)
  expect(mocks.commitStudentImport).toHaveBeenCalledOnce()
  expect((screen.getByRole('button', { name: 'Đóng' }) as HTMLButtonElement).disabled).toBe(true)
  await act(async () => resolve({ created: 1 }))
})

it.each([new File(['data'], 'students.xls'), new File([], 'students.csv')])('rejects an invalid file: $name', invalid => {
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />); selectScope(); chooseFile(invalid)
  expect(screen.getByRole('alert')).toBeTruthy(); expect(mocks.previewStudentImport).not.toHaveBeenCalled()
})

it('denies non-admin', () => {
  mocks.useAuthSession.mockReturnValue({ session: { user: { roles: ['STUDENT'] } } })
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />)
  expect(screen.queryByLabelText('File danh sách sinh viên')).toBeNull(); expect(createButton().disabled).toBe(true)
})

it('downloads Excel (.xlsx) template and shows auto-verification guidance without raw codes', () => {
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />)
  expect(screen.getByRole('link', { name: 'Tải mẫu Excel (.xlsx)' }).getAttribute('href')).toBe('/templates/student-accounts-import.xlsx')
  expect(screen.queryByRole('checkbox', { name: /VERIFIED|đã xác minh/i })).toBeNull()
  expect(screen.queryByText(/\(PENDING\)/)).toBeNull()
  expect(screen.queryByText(/ADMIN_NOT_ACADEMIC_AUTHORITY/)).toBeNull()
  expect(screen.getByText(/tự động xác thực hồ sơ học vụ/i)).toBeTruthy()
})

it('humanizes 403 and 422 OFFICIAL_ROSTER_REFERENCE_REQUIRED errors cleanly', async () => {
  mocks.previewStudentImport.mockRejectedValueOnce(
    new HttpError('Forbidden', 403, { code: 'ADMIN_NOT_ACADEMIC_AUTHORITY' }),
  )
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />)
  selectScope()
  chooseFile()
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước danh sách' }))
  expect((await screen.findByRole('alert')).textContent).toContain('chưa có vai trò Cán bộ Khoa')

  mocks.previewStudentImport.mockResolvedValueOnce({ majorId: 7, majorName: 'SE', departmentName: 'IT', canCommit: true, rows: [{ account, errors: [] }] })
  mocks.commitStudentImport.mockRejectedValueOnce(
    new HttpError('Unprocessable', 422, { code: 'OFFICIAL_ROSTER_REFERENCE_REQUIRED' }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Xem trước danh sách' }))
  await screen.findByRole('region', { name: 'Danh sách tài khoản sẽ tạo' })
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }))
  fireEvent.click(createButton())
  expect((await screen.findByRole('alert')).textContent).toContain('mã tham chiếu danh sách sinh viên chính thức')
})

it('allows DEPARTMENT_STAFF and locks departmentId to the Staff actor department (V5-POL-03 — T05)', async () => {
  mocks.useAuthSession.mockReturnValue({
    session: { accessToken: 'staff-token', user: { id: 30, roles: ['DEPARTMENT_STAFF'] } },
  })
  const staffWorkflow = {
    currentUser: { id: 30, email: 'staff@fpt.edu.vn', fullName: 'Cán bộ Khoa IT', roles: ['DEPARTMENT_STAFF'] },
    workflowContext: null,
    academic: {
      organization: null,
      departments: [{ id: 5, code: 'MKT', name: 'Khoa Marketing', isActive: true }],
      majors: [],
      currentSemesters: [],
      selectedSemester: null,
      periods: [],
      hasActiveDepartmentScope: true,
      hasEligibleStudentProfile: false,
      issues: [],
    },
    authorization: { roles: ['DEPARTMENT_STAFF'], permissions: [], departmentIds: [5], majorIds: [] },
    status: 'ready',
    error: null,
    errorKind: null,
    refresh: vi.fn(),
  } satisfies AcademicWorkflowContextValue

  const refresh = vi.fn()
  render(
    <AcademicWorkflowContext.Provider value={staffWorkflow}>
      <StudentImportDialog onClose={vi.fn()} onImported={refresh} />
    </AcademicWorkflowContext.Provider>,
  )

  const deptSelect = screen.getByLabelText('Bộ môn') as HTMLSelectElement
  expect(deptSelect.value).toBe('5')
  expect(deptSelect.disabled).toBe(true)
  expect(screen.getByText(/Phạm vi Bộ môn được cố định theo đơn vị bạn phụ trách/)).toBeTruthy()

  await preview()
  expect(mocks.previewStudentImport).toHaveBeenCalledWith(file, 7, 'staff-token', expect.any(AbortSignal))
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }))
  fireEvent.click(createButton())
  await screen.findByText(/Đã tạo và tự động xác thực 1 tài khoản/)
  expect(refresh).toHaveBeenCalledOnce()
})

it('resolves DEPARTMENT_STAFF scope from authorization.departmentIds instead of first academic catalog entry', async () => {
  mocks.useAuthSession.mockReturnValue({
    session: { accessToken: 'staff-token', user: { id: 30, roles: ['DEPARTMENT_STAFF'] } },
  })
  const multiDeptWorkflow = {
    currentUser: { id: 30, email: 'staff@fpt.edu.vn', fullName: 'Cán bộ Khoa Marketing', roles: ['DEPARTMENT_STAFF'] },
    workflowContext: null,
    academic: {
      organization: null,
      departments: [
        { id: 1, code: 'IT', name: 'Khoa CNTT', isActive: true },
        { id: 5, code: 'MKT', name: 'Khoa Marketing', isActive: true },
      ],
      majors: [],
      currentSemesters: [],
      selectedSemester: null,
      periods: [],
      hasActiveDepartmentScope: true,
      hasEligibleStudentProfile: false,
      issues: [],
    },
    authorization: { roles: ['DEPARTMENT_STAFF'], permissions: [], departmentIds: [5], majorIds: [] },
    status: 'ready',
    error: null,
    errorKind: null,
    refresh: vi.fn(),
  } satisfies AcademicWorkflowContextValue

  render(
    <AcademicWorkflowContext.Provider value={multiDeptWorkflow}>
      <StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />
    </AcademicWorkflowContext.Provider>,
  )

  const deptSelect = screen.getByLabelText('Bộ môn') as HTMLSelectElement
  expect(deptSelect.value).toBe('5')
  expect(deptSelect.disabled).toBe(true)
})

it('fails closed when DEPARTMENT_STAFF has no resolved authorized department scope (V5-POL-03)', () => {
  mocks.useAuthSession.mockReturnValue({
    session: { accessToken: 'staff-token', user: { id: 31, roles: ['DEPARTMENT_STAFF'] } },
  })
  const unscopedWorkflow = {
    currentUser: { id: 31, email: 'staff-unscoped@fpt.edu.vn', fullName: 'Cán bộ chưa gán Khoa', roles: ['DEPARTMENT_STAFF'] },
    workflowContext: null,
    academic: {
      organization: null,
      departments: [
        { id: 1, code: 'IT', name: 'Khoa CNTT', isActive: true },
        { id: 5, code: 'MKT', name: 'Khoa Marketing', isActive: true },
      ],
      majors: [],
      currentSemesters: [],
      selectedSemester: null,
      periods: [],
      hasActiveDepartmentScope: false,
      hasEligibleStudentProfile: false,
      issues: [],
    },
    authorization: { roles: ['DEPARTMENT_STAFF'], permissions: [], departmentIds: [], majorIds: [] },
    status: 'ready',
    error: null,
    errorKind: null,
    refresh: vi.fn(),
  } satisfies AcademicWorkflowContextValue

  render(
    <AcademicWorkflowContext.Provider value={unscopedWorkflow}>
      <StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />
    </AcademicWorkflowContext.Provider>,
  )

  const deptSelect = screen.getByLabelText('Bộ môn') as HTMLSelectElement
  expect(deptSelect.value).toBe('')
  expect(deptSelect.disabled).toBe(true)
  expect(screen.getByRole('alert').textContent).toMatch(/Chưa xác định được phạm vi Khoa\/Bộ môn/)
  expect((screen.getByRole('button', { name: 'Xem trước danh sách' }) as HTMLButtonElement).disabled).toBe(true)
})

it('sends officialRosterReference and requireGoogleSso when provided on commit (T23)', async () => {
  render(<StudentImportDialog onClose={vi.fn()} onImported={vi.fn()} />)
  fireEvent.change(screen.getByLabelText(/Mã danh sách \/ Số công văn gốc từ FAP/i), { target: { value: 'FAP-FA26-SE-009' } })
  fireEvent.click(screen.getByRole('checkbox', { name: /Bắt buộc đăng nhập Google SSO/i }))
  await preview()
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }))
  fireEvent.click(createButton())
  await screen.findByText(/Đã tạo và tự động xác thực 1 tài khoản/)
  expect(mocks.commitStudentImport).toHaveBeenCalledWith(
    7,
    [account],
    'token',
    expect.any(AbortSignal),
    { requireGoogleSso: true, markProfilesVerified: true, officialRosterReference: 'FAP-FA26-SE-009' },
  )
})

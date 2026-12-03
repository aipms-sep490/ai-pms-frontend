import { HttpError } from '../../services/http/http-client'
import { ERROR_CODE_MAP, hasMappedHttpErrorCode, humanizeHttpError } from '../../services/http/humanize-http-error'
import type { ApiProblemBlocker } from '../../types/api.types'

export interface AcademicErrorSetupAction {
  label: string
  to: string
}

export interface AcademicError {
  message: string
  action?: 'retry' | 'reload'
  fields?: Record<string, string>
  code?: string
  blockingItems?: string[]
  setupAction?: AcademicErrorSetupAction
}

const TRACK_LABELS: Record<string, string> = {
  IT_ONLY: 'Đơn ngành CNTT',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành CNTT × Marketing',
}

const PERIOD_LABELS: Record<string, string> = {
  REGISTRATION: 'Đăng ký',
  PROJECT_REVIEW: 'Thẩm định',
  SUPERVISOR_SELECTION: 'Phân công hướng dẫn',
  EXECUTION: 'Thực hiện',
  FINAL_SUBMISSION: 'Bàn giao cuối kỳ',
  EVALUATION: 'Đánh giá',
}

function hasVietnamese(value: string): boolean {
  return /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i.test(value)
}

function localizeBlocker(blocker: ApiProblemBlocker): string {
  const code = (blocker.code ?? '').trim().toUpperCase()
  const combined = `${blocker.target ?? ''} ${blocker.message ?? ''}`

  if (code === 'PERIOD_CALENDAR_NOT_CONFIGURED') {
    const hasReg = /\bREGISTRATION\b/i.test(combined)
    const hasExec = /\bEXECUTION\b/i.test(combined)
    if (hasReg && hasExec) return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Đăng ký và Thực hiện.'
    if (hasReg) return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Đăng ký (REGISTRATION).'
    if (hasExec) return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Thực hiện (EXECUTION).'
    return ERROR_CODE_MAP.PERIOD_CALENDAR_NOT_CONFIGURED
  }

  if (code === 'BLUEPRINT_NOT_PUBLISHED' || code === 'TRACK_BLUEPRINT_MISSING') {
    const tracks = combined.match(/\b(IT_ONLY|MKT_ONLY|IT_MKT)\b/g)
    if (tracks?.length) {
      const translated = Array.from(new Set(tracks)).map(t => TRACK_LABELS[t] ?? t).join(', ')
      return `Chưa công bố Khung kế hoạch học vụ (Blueprint) cho: ${translated}.`
    }
    return ERROR_CODE_MAP.BLUEPRINT_NOT_PUBLISHED
  }

  if (code === 'REQUIRED_PERIOD_MISSING' || code === 'MISSING_REQUIRED_PERIOD' || code === 'EXECUTION_WINDOW_REQUIRED') {
    const periods = combined.match(/\b(REGISTRATION|PROJECT_REVIEW|SUPERVISOR_SELECTION|EXECUTION|FINAL_SUBMISSION|EVALUATION)\b/g)
    if (periods?.length) {
      const translated = Array.from(new Set(periods)).map(p => PERIOD_LABELS[p] ?? p).join(', ')
      return `Học kỳ chưa tạo đủ giai đoạn bắt buộc: ${translated}.`
    }
    return ERROR_CODE_MAP.EXECUTION_WINDOW_REQUIRED
  }

  if (code && Object.hasOwn(ERROR_CODE_MAP, code)) {
    return ERROR_CODE_MAP[code]
  }

  if (blocker.message && hasVietnamese(blocker.message)) {
    return blocker.message
  }

  return 'Còn điều kiện tiên quyết học vụ chưa hoàn tất trước khi kích hoạt giai đoạn.'
}

function resolveSetupAction(code: string, blockers: ApiProblemBlocker[]): AcademicErrorSetupAction | undefined {
  const codes = new Set([code, ...blockers.map(b => (b.code ?? '').trim().toUpperCase())].filter(Boolean))
  if (codes.has('PERIOD_CALENDAR_NOT_CONFIGURED')) {
    const calTarget = blockers
      .filter(b => (b.code ?? '').trim().toUpperCase() === 'PERIOD_CALENDAR_NOT_CONFIGURED')
      .map(b => `${b.target ?? ''} ${b.message ?? ''}`)
      .join(' ')
    const periodParam = /\bREGISTRATION\b/i.test(calTarget) && !/\bEXECUTION\b/i.test(calTarget)
      ? '&periodType=REGISTRATION'
      : /\bEXECUTION\b/i.test(calTarget)
        ? '&periodType=EXECUTION'
        : ''
    return {
      label: 'Cấu hình Lịch làm việc & Ngày nghỉ lễ',
      to: `/department/blueprints?tab=calendar${periodParam}`,
    }
  }
  if (codes.has('BLUEPRINT_NOT_PUBLISHED') || codes.has('TRACK_BLUEPRINT_MISSING')) {
    return {
      label: 'Mở cấu hình AcademicBlueprint',
      to: '/department/blueprints',
    }
  }
  return undefined
}

// Field names are contract data; backend prose, details and trace IDs are never display text.
const fieldCopy: Record<string, { field: string; message: string }> = {
  code: { field: 'code', message: 'Mã bắt đầu bằng chữ hoặc số; chỉ dùng chữ, số, _ hoặc -, tối đa 50 ký tự.' },
  name: { field: 'name', message: 'Nhập tên hợp lệ, tối đa 255 ký tự.' },
  description: { field: 'description', message: 'Mô tả tối đa 1000 ký tự.' },
  organizationid: { field: 'organizationId', message: 'Chọn đơn vị tổ chức hợp lệ.' },
  departmentid: { field: 'departmentId', message: 'Chọn bộ môn hợp lệ.' },
  academicsemesterid: { field: 'semesterId', message: 'Chọn học kỳ hợp lệ.' },
  semesterid: { field: 'semesterId', message: 'Chọn học kỳ hợp lệ.' },
  periodtype: { field: 'periodType', message: 'Chọn loại giai đoạn được hỗ trợ.' },
  startdate: { field: 'startDate', message: 'Kiểm tra ngày bắt đầu học kỳ.' },
  enddate: { field: 'endDate', message: 'Kiểm tra ngày kết thúc; ngày này phải sau hoặc bằng ngày bắt đầu.' },
  startat: { field: 'startAt', message: 'Kiểm tra thời gian bắt đầu giai đoạn.' },
  endat: { field: 'endAt', message: 'Kiểm tra thời gian kết thúc; thời điểm này phải sau thời gian bắt đầu.' },
  minteamsize: { field: 'minTeamSize', message: 'Kiểm tra số thành viên tối thiểu và giới hạn tối đa.' },
  maxteamsize: { field: 'maxTeamSize', message: 'Kiểm tra số thành viên tối đa và giới hạn tối thiểu.' },
  mindistinctmajors: { field: 'minDistinctMajors', message: 'Số ngành tối thiểu phải từ 1 đến số thành viên tối đa.' },
  maxprojectspersupervisor: { field: 'maxProjectsPerSupervisor', message: 'Số đồ án tối đa mỗi giảng viên phải từ 1 trở lên.' },
  allowedprojectmodes: { field: 'allowedProjectModes', message: 'Chọn ít nhất một phương thức đồ án được hỗ trợ.' },
  allowedproposalsources: { field: 'allowedProposalSources', message: 'Chọn ít nhất một nguồn đề tài được hỗ trợ.' },
  effectivefrom: { field: 'effectiveFrom', message: 'Kiểm tra thời điểm bắt đầu hiệu lực.' },
  effectiveto: { field: 'effectiveTo', message: 'Kiểm tra thời điểm kết thúc hiệu lực; phải sau thời điểm bắt đầu.' },
  policy: { field: 'policy', message: 'Kiểm tra phương thức, nguồn đề tài, số thành viên và khoảng hiệu lực của chính sách.' },
}

export function academicError(reason: unknown, context: 'governance' | 'policy'): AcademicError {
  if (reason instanceof HttpError) {
    if (reason.status === 403) return { message: context === 'policy' ? 'Bạn chưa có quyền quản lý chính sách của giai đoạn này.' : 'Bạn chưa có quyền quản trị cấu hình này.' }
    if (reason.status === 401) return { message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' }
    if (reason.status === 404) return { message: context === 'policy' ? 'Không tìm thấy giai đoạn hoặc chưa có chính sách đang hiệu lực.' : 'Không tìm thấy cấu hình học vụ. Hãy tải lại danh sách để kiểm tra.', action: 'reload' }
    if (reason.status === 409) {
      const code = (reason.problem?.code ?? reason.problem?.errorCode ?? '').trim().toUpperCase()
      const blockers = Array.isArray(reason.problem?.blockingRequirements) ? reason.problem.blockingRequirements : []
      // This shared identifier exists in the merged BE WorkflowErrorCodes contract.
      if (code === 'STALE_CONCURRENCY_TOKEN') return { message: 'Dữ liệu đã thay đổi. Hãy tải lại rồi chọn bản mới trước khi sửa tiếp.', action: 'reload' }
      const blockingItems = Array.from(new Set(blockers.map(localizeBlocker)))
      const setupAction = resolveSetupAction(code, blockers)
      if (hasMappedHttpErrorCode(code) || blockingItems.length > 0) {
        return {
          message: hasMappedHttpErrorCode(code)
            ? humanizeHttpError(reason)
            : 'Chưa thể kích hoạt giai đoạn do còn điều kiện tiên quyết chưa hoàn tất:',
          action: 'reload',
          ...(code ? { code } : {}),
          ...(blockingItems.length > 0 ? { blockingItems } : {}),
          ...(setupAction ? { setupAction } : {}),
        }
      }
      return context === 'policy'
        ? { message: 'Chưa thể lưu chính sách do xung đột với dữ liệu hiện có. Hãy tải lại, đối chiếu phiên bản và điều kiện áp dụng trước khi sửa tiếp.', action: 'reload' }
        : { message: 'Cấu hình chưa thể lưu do xung đột với dữ liệu hiện có. Hãy kiểm tra mã, khoảng thời gian và trạng thái của các giai đoạn hoặc học kỳ trước khi lưu lại.' }
    }
    if (reason.status === 400 || reason.status === 422) {
      const fields: Record<string, string> = {}
      for (const key of Object.keys(reason.problem?.errors ?? {})) {
        const name = key.replace(/^\$\./, '').replace(/^policy\./i, '').toLowerCase()
        if (Object.hasOwn(fieldCopy, name)) {
          const field = fieldCopy[name]
          fields[field.field] = field.message
        }
      }
      return { message: 'Dữ liệu chưa đáp ứng các điều kiện áp dụng. Hãy kiểm tra các trường và điều chỉnh trước khi lưu lại.', fields }
    }
    if (reason.status >= 400 && reason.status < 500) return { message: 'Chưa thể hoàn tất thao tác này. Hãy kiểm tra quyền và điều kiện áp dụng.' }
  }
  return { message: context === 'policy' ? 'Không thể đồng bộ phiên bản chính sách. Hãy thử tải lại.' : 'Không thể đồng bộ cấu hình học vụ. Hãy thử lại.', action: 'retry' }
}

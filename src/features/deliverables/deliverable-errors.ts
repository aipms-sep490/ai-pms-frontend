import { HttpError } from '../../services/http/http-client'
import { workflowErrorFromCode, type WorkflowErrorFeedback } from '../execution/execution-error-codes'

const fieldMessages: Record<string, string> = {
  file: 'Kiểm tra tệp đã chọn.',
  note: 'Kiểm tra ghi chú phiên bản.',
  title: 'Kiểm tra tên hạng mục.',
  description: 'Kiểm tra mô tả hạng mục.',
  deliverableType: 'Kiểm tra loại hạng mục.',
  dueAt: 'Hạn nộp phải nằm sau thời điểm hiện tại.',
  evidenceScope: 'Kiểm tra phạm vi áp dụng của hạng mục.',
  targetMajorId: 'Hãy chọn chuyên ngành áp dụng hợp lệ.',
  targetStudentId: 'Hãy chọn thành viên áp dụng hợp lệ.',
  milestoneId: 'Kiểm tra mốc tiến độ đã chọn.',
  feedback: 'Kiểm tra nhận xét bắt buộc.',
}

const VIETNAMESE_DIACRITICS = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i

function formatMaxBytes(maxBytes: unknown): string {
  const numeric = typeof maxBytes === 'number' ? maxBytes : Number(maxBytes)
  if (!Number.isFinite(numeric) || numeric <= 0) return '20 MiB'
  const mib = numeric / (1024 * 1024)
  return Number.isInteger(mib) ? `${mib} MiB` : `${mib.toFixed(1)} MiB`
}

function translateFieldDetail(field: string, rawMessages: readonly string[] | undefined): { text: string; specific: boolean } {
  const fallback = fieldMessages[field]
  if (!rawMessages?.length) return { text: fallback, specific: false }
  const joined = rawMessages.join(' ').trim()
  if (!joined) return { text: fallback, specific: false }

  if (field === 'file') {
    if (/extension and mime type must match|unsupported format|invalid content type/i.test(joined)) {
      return {
        text: 'Định dạng tệp hoặc kiểu nội dung (MIME) không được hỗ trợ. Chỉ chấp nhận: PDF, DOCX, XLSX, PPTX, PNG, JPG, JPEG, ZIP.',
        specific: true,
      }
    }
    if (/content does not match|declared format|macro|vba/i.test(joined)) {
      return {
        text: 'Nội dung tệp không khớp phần mở rộng đã khai báo, tệp nén bị lỗi hoặc tài liệu Office có chứa macro không an toàn.',
        specific: true,
      }
    }
    if (/exceeds\s+\d+\s*mib|too large|size limit/i.test(joined)) {
      const match = joined.match(/(\d+\s*MiB)/i)
      return {
        text: `Tệp vượt quá dung lượng tối đa cho phép (${match ? match[1] : '20 MiB'}).`,
        specific: true,
      }
    }
    if (/file name or size is invalid/i.test(joined)) {
      return {
        text: 'Tên tệp chứa ký tự không hợp lệ hoặc tệp đang rỗng (0 byte).',
        specific: true,
      }
    }
    if (/size does not match/i.test(joined)) {
      return {
        text: 'Kích thước tệp tải lên không khớp nội dung thực tế. Vui lòng chọn lại tệp và thử lại.',
        specific: true,
      }
    }
    if (/quarantine|security scan|malicious|unsafe/i.test(joined)) {
      return {
        text: 'Tệp không vượt qua bước kiểm tra bảo mật nên đã bị từ chối/cách ly. Hãy kiểm tra lại tệp trước khi nộp.',
        specific: true,
      }
    }
  }

  if (field === 'dueAt' && /future|hạn nộp/i.test(joined)) {
    return { text: 'Hạn nộp phải nằm sau thời điểm hiện tại.', specific: true }
  }

  // Pass through clear Vietnamese server messages (never raw English/trace strings).
  if (VIETNAMESE_DIACRITICS.test(joined) && !/trace|exception|stack/i.test(joined)) {
    return { text: rawMessages[0].trim(), specific: true }
  }

  return { text: fallback, specific: false }
}

function safeFieldErrors(reason: HttpError): { fieldErrors: Record<string, string>; specificSummary: string | null } {
  const fieldErrors: Record<string, string> = {}
  const specificMessages: string[] = []
  for (const [rawKey, rawValues] of Object.entries(reason.problem?.errors ?? {})) {
    const normalized = rawKey.replace(/^request\./i, '')
    const field = Object.keys(fieldMessages).find(key => key.toLowerCase() === normalized.toLowerCase())
    if (field) {
      const translated = translateFieldDetail(field, Array.isArray(rawValues) ? rawValues : undefined)
      fieldErrors[field] = translated.text
      if (translated.specific) specificMessages.push(translated.text)
    }
  }
  return {
    fieldErrors,
    specificSummary: specificMessages.length > 0 ? specificMessages.join(' ') : null,
  }
}

export function deliverableError(reason: unknown): WorkflowErrorFeedback {
  if (reason instanceof HttpError) {
    if (reason.status === 401) return { message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', retryable: false }
    if (reason.status === 403) return { message: 'Bạn không có quyền thực hiện thao tác này trong đồ án hiện tại.', retryable: false }
    if (reason.status === 404) return { message: 'Hạng mục hoặc phiên bản không còn tồn tại trong phạm vi được cấp.', retryable: false }
    const code = (reason.problem?.code ?? reason.problem?.errorCode ?? '').toUpperCase()
    if (reason.status === 413 || code === 'UPLOAD_TOO_LARGE' || code === 'PAYLOAD_TOO_LARGE') {
      const maxLabel = formatMaxBytes(reason.problem?.maxBytes)
      const msg = `Tệp vượt quá giới hạn dung lượng cho phép (tối đa ${maxLabel}). Vui lòng nén nhỏ hơn hoặc tách tệp.`
      return { message: msg, retryable: false, fieldErrors: { file: msg } }
    }
    if (code === 'FILE_QUARANTINED') {
      const detail = typeof reason.problem?.detail === 'string' && VIETNAMESE_DIACRITICS.test(reason.problem.detail)
        ? reason.problem.detail
        : 'Tệp không vượt qua kiểm tra bảo mật (chứa macro, cấu trúc lỗi hoặc bị cách ly) và đã bị từ chối.'
      return { message: detail, retryable: false, fieldErrors: { file: detail } }
    }
    const known = workflowErrorFromCode(reason.problem?.code ?? reason.problem?.errorCode)
    if (known && reason.status < 500) return known
    if (reason.status === 409) return { message: 'Chưa thể xác nhận thao tác. Tải lại dữ liệu để đối chiếu trạng thái trước khi thử lại.', retryable: false }
    if (reason.status === 400 || reason.status === 422) {
      const { fieldErrors, specificSummary } = safeFieldErrors(reason)
      const detailText = typeof reason.problem?.detail === 'string' ? reason.problem.detail.trim() : ''
      const translatedDetail = !specificSummary && detailText
        ? translateFieldDetail('file', [detailText])
        : null
      const summary = specificSummary
        ?? (translatedDetail?.specific ? translatedDetail.text : null)
        ?? 'Dữ liệu không hợp lệ hoặc đồ án chưa ở trạng thái cho phép. Kiểm tra các trường được đánh dấu.'
      return {
        message: summary,
        retryable: false,
        ...(Object.keys(fieldErrors).length ? { fieldErrors } : {}),
      }
    }
  }
  return { message: 'Không thể xác nhận kết quả từ máy chủ. Tải lại dữ liệu trước khi thực hiện thêm thao tác.', retryable: true, nextAction: 'retry' }
}

export function needsAuthoritativeRefresh(reason: unknown): boolean {
  if (!(reason instanceof HttpError) || reason.status !== 409) return false
  // A 409 can make the current list stale even when the user must not retry the write.
  // These two codes do not change the deliverable state shown on this page.
  return reason.problem?.code !== 'EXECUTION_WINDOW_REQUIRED'
    && reason.problem?.code !== 'MILESTONE_NOT_IN_PROJECT'
}

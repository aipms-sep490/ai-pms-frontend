export interface EligibilityRuleCopy {
  title: string
  detail: string
  recovery: string
  bannerTitle?: string
  bannerHint?: string
}

export interface EligibilityIssueInput {
  ruleCode: string
  message: string
  majorId?: number | null
  expectedValue?: string | null
  actualValue?: string | null
}

const DEFAULT_RECOVERY = 'Kiểm tra lại thông tin hoặc liên hệ bộ môn để được hỗ trợ.'

const ISSUE_CATALOG: Record<string, EligibilityRuleCopy> = {
  TOO_FEW_MEMBERS: {
    title: 'Chưa đủ thành viên',
    detail: 'Nhóm cần thêm thành viên đủ điều kiện trước khi đăng ký.',
    recovery: 'Mời thêm thành viên phù hợp.',
    bannerTitle: 'Chưa đủ số lượng thành viên tối thiểu',
    bannerHint: 'Nhóm chưa đạt số thành viên tối thiểu theo quy định của đợt đăng ký.',
  },
  TOO_MANY_MEMBERS: {
    title: 'Vượt sĩ số tối đa',
    detail: 'Số thành viên vượt giới hạn của đợt đăng ký.',
    recovery: 'Trưởng nhóm cần điều chỉnh danh sách thành viên.',
    bannerTitle: 'Vượt quá số lượng thành viên cho phép',
    bannerHint: 'Nhóm vượt quá số thành viên tối đa theo quy định của đợt đăng ký.',
  },
  EXACTLY_ONE_LEADER_REQUIRED: {
    title: 'Cần đúng một trưởng nhóm',
    detail: 'Danh sách hiện tại chưa có duy nhất một trưởng nhóm.',
    recovery: 'Kiểm tra lại vai trò của các thành viên.',
    bannerTitle: 'Cần duy nhất 1 Trưởng nhóm',
    bannerHint: 'Vui lòng chỉ định một thành viên làm Trưởng nhóm điều phối.',
  },
  INELIGIBLE_MEMBER: {
    title: 'Có thành viên chưa đủ điều kiện học vụ',
    detail: 'Một hoặc nhiều thành viên chưa có hồ sơ học vụ hợp lệ.',
    recovery: 'Liên hệ bộ môn để kiểm tra hồ sơ hoặc điều chỉnh danh sách thành viên.',
    bannerTitle: 'Có thành viên chưa đủ điều kiện làm đồ án',
    bannerHint: 'Vui lòng kiểm tra lại hồ sơ học vụ hoặc tư cách sinh viên của các thành viên.',
  },
  TEAM_MUST_BE_SINGLE_MAJOR: {
    title: 'Thành viên chưa phù hợp với đồ án đơn ngành',
    detail: 'Các thành viên cần thuộc cùng chuyên ngành đăng ký.',
    recovery: 'Kiểm tra thành viên và hình thức đồ án đã chọn.',
    bannerTitle: 'Vi phạm quy chế chuyên ngành đơn ngành',
    bannerHint: 'Theo quy định đồ án đơn ngành, toàn bộ thành viên nhóm phải thuộc cùng chuyên ngành.',
  },
  MEMBER_MAJOR_NOT_ALLOWED: {
    title: 'Có thành viên thuộc ngành chưa được đăng ký',
    detail: 'Ngành của thành viên nằm ngoài các ngành tham gia đồ án.',
    recovery: 'Kiểm tra lại danh sách thành viên và phạm vi ngành.',
  },
  PROJECT_MEMBER_MAJOR_NOT_ALLOWED: {
    title: 'Thành viên chưa khớp phạm vi ngành của đề tài',
    detail: 'Có thành viên thuộc chuyên ngành chưa nằm trong yêu cầu của đề tài.',
    recovery: 'Đối chiếu danh sách thành viên với phạm vi ngành của đề tài.',
  },
  PROJECT_MAJOR_QUOTA: {
    title: 'Số lượng thành viên theo ngành của đề tài chưa đạt',
    detail: 'Cơ cấu thành viên theo chuyên ngành chưa đáp ứng yêu cầu của đề tài.',
    recovery: 'Đối chiếu yêu cầu thành viên theo từng chuyên ngành của đề tài.',
  },
  REGISTRATION_WINDOW_UNAVAILABLE: {
    title: 'Đợt đăng ký chưa mở',
    detail: 'Hiện chưa có đợt đăng ký phù hợp.',
    recovery: 'Chờ đợt đăng ký mở hoặc liên hệ bộ môn.',
    bannerTitle: 'Đợt đăng ký đồ án hiện chưa mở',
    bannerHint: 'Vui lòng quay lại trong khung thời gian đăng ký đồ án quy định.',
  },
  TEAM_POLICY_UNCONFIGURED: {
    title: 'Chưa có quy định đăng ký',
    detail: 'Đợt đăng ký chưa được cấu hình đầy đủ.',
    recovery: 'Liên hệ bộ môn để được hỗ trợ.',
    bannerTitle: 'Chính sách nhóm chưa được thiết lập',
    bannerHint: 'Liên hệ bộ môn để kiểm tra cấu hình chính sách đợt đồ án.',
  },
  TEAM_POLICY_INVALID: {
    title: 'Cần kiểm tra quy định đăng ký',
    detail: 'Quy định thành lập nhóm hiện tại chưa hợp lệ hoặc chưa được cấu hình.',
    recovery: 'Liên hệ bộ môn để điều chỉnh.',
  },
  ROSTER_LOCKED: {
    title: 'Danh sách thành viên đã được chốt',
    detail: 'Không thể thay đổi thành viên ở trạng thái đồ án hiện tại.',
    recovery: 'Liên hệ bộ môn nếu cần hỗ trợ.',
    bannerTitle: 'Danh sách thành viên đã bị khóa',
    bannerHint: 'Nhóm đã nộp đề tài hoặc đang trong giai đoạn thẩm định nên không thể thay đổi thành viên.',
  },
  UNSUPPORTED_HYBRID_POLICY: {
    title: 'Hình thức đồ án chưa phù hợp',
    detail: 'Các ngành tham gia chưa phù hợp với quy định của đợt đăng ký.',
    recovery: 'Kiểm tra hình thức đồ án và các ngành tham gia.',
  },
  INVALID_PROJECT_MODE: {
    title: 'Hình thức đồ án chưa hợp lệ',
    detail: 'Cần chọn hình thức đơn ngành hoặc liên ngành phù hợp.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  INVALID_TRACK_CODE: {
    title: 'Nhánh đào tạo chưa hợp lệ',
    detail: 'Mã nhánh chuyên môn đã chọn chưa đúng quy định.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình phạm vi ngành.',
  },
  TRACK_MODE_MISMATCH: {
    title: 'Nhánh đào tạo chưa khớp hình thức đồ án',
    detail: 'Nhánh đào tạo đang chọn không khớp với hình thức đơn ngành hoặc liên ngành.',
    recovery: 'Kiểm tra lại hình thức đồ án và nhánh đào tạo.',
  },
  LEAD_DEPARTMENT_REQUIRED: {
    title: 'Thiếu bộ môn chủ trì',
    detail: 'Nhóm chưa có bộ môn chủ trì hợp lệ.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  MAJOR_REQUIREMENTS_INVALID: {
    title: 'Các ngành tham gia chưa hợp lệ',
    detail: 'Cần kiểm tra lại các ngành đã đăng ký cho đồ án.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  MAJOR_QUOTA_INVALID: {
    title: 'Giới hạn thành viên theo ngành chưa hợp lệ',
    detail: 'Số thành viên tối thiểu hoặc tối đa theo ngành chưa phù hợp.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  MAJOR_QUOTAS_INFEASIBLE: {
    title: 'Giới hạn thành viên theo ngành chưa phù hợp',
    detail: 'Tổng số thành viên theo ngành chưa khớp với quy định của đợt đăng ký.',
    recovery: 'Kiểm tra cấu hình ngành hoặc liên hệ bộ môn.',
  },
  PRIMARY_MAJOR_REQUIRED: {
    title: 'Thiếu ngành đăng ký',
    detail: 'Đồ án đơn ngành cần xác định chuyên ngành tham gia.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  INTERDISCIPLINARY_MAJORS_REQUIRED: {
    title: 'Chưa đủ ngành tham gia',
    detail: 'Đồ án liên ngành cần đủ số ngành theo quy định.',
    recovery: 'Trưởng nhóm kiểm tra lại cấu hình ngành.',
  },
  QUALIFICATION_REQUIRED: {
    title: 'Có thành viên chưa đạt điều kiện tham gia đồ án',
    detail: 'Một hoặc nhiều thành viên chưa có hồ sơ xác nhận đủ điều kiện tham gia đồ án.',
    recovery: 'Thành viên cần nộp chứng nhận ở mục Điều kiện tham gia đồ án để bộ môn xác minh.',
  },
  TRAINING_INCOMPLETE: {
    title: 'Có thành viên chưa hoàn thành đào tạo điều kiện',
    detail: 'Một hoặc nhiều thành viên chưa hoàn thành chương trình đào tạo điều kiện tham gia đồ án.',
    recovery: 'Kiểm tra trạng thái đào tạo ở mục Điều kiện tham gia đồ án hoặc liên hệ bộ môn.',
  },
  QUALIFICATION_PENDING_VERIFICATION: {
    title: 'Chứng nhận điều kiện đang chờ xác minh',
    detail: 'Có thành viên đã nộp chứng nhận tham gia đồ án và đang chờ bộ môn xác minh.',
    recovery: 'Theo dõi trạng thái xác minh ở mục Điều kiện tham gia đồ án.',
  },
  QUALIFICATION_REJECTED: {
    title: 'Chứng nhận điều kiện bị từ chối',
    detail: 'Có thành viên có chứng nhận tham gia đồ án chưa được chấp nhận.',
    recovery: 'Kiểm tra lý do từ chối và nộp lại hồ sơ hợp lệ.',
  },
  QUALIFICATION_NOT_VERIFIED: {
    title: 'Chứng nhận điều kiện chưa được xác minh',
    detail: 'Hồ sơ điều kiện tham gia đồ án của thành viên chưa được xác minh.',
    recovery: 'Liên hệ bộ môn hoặc hoàn tất nộp hồ sơ xác minh.',
  },
  CERTIFICATE_MISSING: {
    title: 'Thiếu chứng chỉ điều kiện tham gia đồ án',
    detail: 'Có thành viên chưa cung cấp số chứng chỉ hoặc tệp chứng chỉ theo quy định.',
    recovery: 'Bổ sung chứng chỉ ở mục Điều kiện tham gia đồ án.',
  },
  CERTIFICATE_EXPIRED: {
    title: 'Chứng chỉ điều kiện đã hết hạn',
    detail: 'Có thành viên có chứng chỉ tham gia đồ án đã hết hiệu lực.',
    recovery: 'Cập nhật và xác minh lại chứng chỉ còn hiệu lực.',
  },
  QUALIFICATION_EXPIRED: {
    title: 'Xác nhận đủ điều kiện đã hết hạn',
    detail: 'Xác nhận điều kiện tham gia đồ án của thành viên đã hết hiệu lực.',
    recovery: 'Cập nhật và xác minh lại hồ sơ điều kiện.',
  },
}

const VIETNAMESE_CHAR_PATTERN = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i

function parseDynamicMajorReason(code: string): { kind: 'MIN' | 'MAX'; majorId?: number } | null {
  const matched = /^(MAJOR_MIN_MEMBERS|MAJOR_MAX_MEMBERS)(?::(\d+))?$/.exec(code.trim())
  if (!matched) return null
  return {
    kind: matched[1] === 'MAJOR_MIN_MEMBERS' ? 'MIN' : 'MAX',
    majorId: matched[2] ? Number(matched[2]) : undefined,
  }
}

function resolveMajorId(issue: EligibilityIssueInput): number | undefined {
  if (typeof issue.majorId === 'number' && issue.majorId > 0) return issue.majorId
  const fromCode = parseDynamicMajorReason(issue.ruleCode)?.majorId
  if (fromCode && fromCode > 0) return fromCode
  const fromMessage = /\bmajor\s+(\d+)\b/i.exec(issue.message)
  return fromMessage ? Number(fromMessage[1]) : undefined
}

function formatMajorSubject(majorId: number | undefined, majorNames: Record<number, string>): string {
  if (!majorId) return 'chuyên ngành đã chọn'
  const resolved = majorNames[majorId]?.trim()
  return resolved ? `chuyên ngành ${resolved}` : `chuyên ngành mã ${majorId}`
}

function formatQuotaProgress(actualValue?: string | null, expectedValue?: string | null): string {
  const actual = actualValue?.trim()
  const expected = expectedValue?.trim()
  if (actual && expected) return ` (hiện có ${actual}/${expected} thành viên)`
  return ''
}

function extractStudentName(message: string): string | null {
  const expiredMatch = /^Student\s+(.+?)'s qualification certificate has expired\.?$/i.exec(message.trim())
  if (expiredMatch) return expiredMatch[1].trim()
  const ineligibleMatch = /^Student\s+(.+?)\s+does not meet the qualification requirements\.?$/i.exec(message.trim())
  if (ineligibleMatch) return ineligibleMatch[1].trim()
  return null
}

/**
 * Translates an eligibility reason code (`team.eligibility.reasons`) into structured Vietnamese UI copy.
 */
export function localizeEligibilityReason(
  code: string,
  majorNames: Record<number, string> = {},
): EligibilityRuleCopy & { majorId?: number } {
  const dynamic = parseDynamicMajorReason(code)
  if (dynamic) {
    const isMin = dynamic.kind === 'MIN'
    const majorName = dynamic.majorId ? majorNames[dynamic.majorId]?.trim() : undefined
    return {
      majorId: dynamic.majorId,
      title: isMin ? 'Một ngành chưa đủ thành viên' : 'Một ngành vượt sĩ số cho phép',
      detail: majorName
        ? (isMin
          ? `Số thành viên của chuyên ngành ${majorName} chưa đạt mức tối thiểu.`
          : `Số thành viên của chuyên ngành ${majorName} vượt mức tối đa.`)
        : (isMin ? 'Số thành viên của ngành chưa đạt mức tối thiểu.' : 'Số thành viên của ngành vượt mức tối đa.'),
      recovery: 'Đối chiếu yêu cầu theo ngành bên dưới và điều chỉnh thành viên.',
    }
  }

  const baseCode = code.split(':')[0]
  const known = ISSUE_CATALOG[baseCode]
  if (known) return known

  return {
    title: 'Có điều kiện đăng ký chưa đạt',
    detail: 'Nhóm chưa đáp ứng đầy đủ điều kiện đăng ký hiện tại.',
    recovery: DEFAULT_RECOVERY,
  }
}

/**
 * Formats a persisted eligibility check issue (`EligibilityCheck.issues`) into clear Vietnamese text,
 * resolving major names and hiding raw backend English strings or numeric IDs when known.
 */
export function formatEligibilityIssueMessage(
  issue: EligibilityIssueInput,
  majorNames: Record<number, string> = {},
): string {
  const code = issue.ruleCode.trim()
  const dynamic = parseDynamicMajorReason(code)
  if (dynamic) {
    const subject = formatMajorSubject(resolveMajorId(issue), majorNames)
    const progress = formatQuotaProgress(issue.actualValue, issue.expectedValue)
    return dynamic.kind === 'MIN'
      ? `Số thành viên của ${subject} chưa đạt mức tối thiểu${progress}.`
      : `Số thành viên của ${subject} vượt quá mức tối đa${progress}.`
  }

  const baseCode = code.split(':')[0]
  if (baseCode === 'PROJECT_MAJOR_QUOTA') {
    const subject = formatMajorSubject(resolveMajorId(issue), majorNames)
    const actual = issue.actualValue?.trim()
    const expected = issue.expectedValue?.trim()
    if (actual && expected) {
      return `Số thành viên của ${subject} chưa đáp ứng yêu cầu đề tài (hiện có ${actual}, yêu cầu ${expected} thành viên).`
    }
    return `Cơ cấu thành viên của ${subject} chưa đáp ứng yêu cầu hoặc nằm ngoài phạm vi đề tài.`
  }

  const studentName = extractStudentName(issue.message)
  if (studentName) {
    const studentTemplates: Record<string, string> = {
      CERTIFICATE_EXPIRED: `Chứng chỉ điều kiện tham gia đồ án của sinh viên ${studentName} đã hết hạn.`,
      QUALIFICATION_EXPIRED: `Xác nhận điều kiện tham gia đồ án của sinh viên ${studentName} đã hết hạn.`,
      TRAINING_INCOMPLETE: `Sinh viên ${studentName} chưa hoàn thành đào tạo điều kiện tham gia đồ án.`,
      QUALIFICATION_PENDING_VERIFICATION: `Chứng nhận điều kiện tham gia đồ án của sinh viên ${studentName} đang chờ xác minh.`,
      QUALIFICATION_REJECTED: `Chứng nhận điều kiện tham gia đồ án của sinh viên ${studentName} đã bị từ chối.`,
      QUALIFICATION_NOT_VERIFIED: `Hồ sơ điều kiện tham gia đồ án của sinh viên ${studentName} chưa được xác minh.`,
      CERTIFICATE_MISSING: `Sinh viên ${studentName} còn thiếu thông tin hoặc tệp chứng chỉ điều kiện tham gia đồ án.`,
      QUALIFICATION_REQUIRED: `Sinh viên ${studentName} chưa đáp ứng điều kiện tham gia đồ án.`,
    }
    if (studentTemplates[baseCode]) return studentTemplates[baseCode]
  }

  const historyDirectMessages: Record<string, string> = {
    TOO_FEW_MEMBERS: 'Nhóm chưa đủ số lượng thành viên tối thiểu theo quy định.',
    TOO_MANY_MEMBERS: 'Nhóm vượt quá số lượng thành viên tối đa theo quy định.',
    EXACTLY_ONE_LEADER_REQUIRED: 'Nhóm phải có đúng một trưởng nhóm.',
    INELIGIBLE_MEMBER: 'Có thành viên chưa đáp ứng đủ điều kiện học vụ.',
    TEAM_MUST_BE_SINGLE_MAJOR: 'Tất cả thành viên phải thuộc cùng một chuyên ngành theo quy định đồ án đơn ngành.',
    MEMBER_MAJOR_NOT_ALLOWED: 'Có thành viên thuộc chuyên ngành chưa nằm trong phạm vi ngành đã cấu hình của nhóm.',
    PROJECT_MEMBER_MAJOR_NOT_ALLOWED: 'Có thành viên thuộc chuyên ngành chưa nằm trong yêu cầu của đề tài.',
  }
  if (historyDirectMessages[baseCode]) return historyDirectMessages[baseCode]

  const known = ISSUE_CATALOG[baseCode]
  if (known) return known.detail

  const trimmed = issue.message.trim()
  if (trimmed && VIETNAMESE_CHAR_PATTERN.test(trimmed)) return trimmed
  return 'Nhóm chưa đáp ứng đầy đủ điều kiện kiểm tra hiện tại.'
}

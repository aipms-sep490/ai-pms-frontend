/**
 * Từ điển thuật ngữ chuẩn AI-PMS V5.2 — đồng nhất 100% tiếng Việt học thuật,
 * ngôn ngữ chuyên ngành và thuyết trình; khớp hoàn toàn với contract BE `a8946af`.
 */

export const V5_TERMS = {
  stage: 'Chặng',
  previousStage: 'Chặng trước',
  stageReviewer: 'Phản biện Chặng',
  stageReviewSession: 'Phiên đánh giá Chặng',
  referenceGuide: 'Tài liệu gợi ý tham khảo',
  confirmedFinal: 'Đã xác nhận bản cuối',
  finalSubmissionLocked: 'Đã xác nhận bản cuối',
  confirmFinalAction: 'Xác nhận phiên bản cuối',
  overrideConfirmAction: 'Xác nhận thay (Quá hạn)',
  mentorMkt: 'Cố vấn Marketing',
  primarySupervisor: 'GVHD chính',
  peerContribution: 'Đánh giá chéo nội bộ',
  championLabel: 'Thành viên nổi bật',
  eduNextPortal: 'EduNext',
  fapPortal: 'FAP',
  flmPortal: 'FLM',
} as const

export const V5_LABELS: Record<string, string> = {
  // Chuẩn hóa thuật ngữ Chặng & Phản biện (thay thế hoàn toàn Review Gate / Evaluator V4)
  REVIEW_GATE: 'Chặng',
  PREVIOUS_GATE: 'Chặng trước',
  STAGE_REVIEW_SESSION: 'Phiên đánh giá Chặng',
  REVIEWER: 'Phản biện Chặng',
  EVALUATOR: 'Phản biện Chặng',
  TEMPLATE: 'Tài liệu gợi ý tham khảo',

  // Quy trình xác nhận hồ sơ cuối kỳ V5.2 (Mentor MKT -> GVHD -> EduNext)
  OPEN: 'Đang soạn thảo',
  PENDING_MENTOR_CHECK: 'Chờ Cố vấn chuyên ngành kiểm tra',
  PENDING_SUPERVISOR_LOCK: 'Chờ GVHD chính xác nhận',
  // Trạng thái chung (Chặng đánh giá / Gantt): LOCKED luôn là "Chưa mở";
  // Riêng trạng thái khóa Bàn giao cuối kỳ dùng `finalSubmissionStatusLabel` ("Đã xác nhận bản cuối").
  LOCKED: 'Chưa mở',
  REOPENED: 'Đã mở lại chỉnh sửa',
  APPROVE_MENTOR_CHECK: 'Xác nhận phần Marketing đạt',
  RETURN_TO_OPEN: 'Trả về chỉnh sửa',

  // Điều kiện bảo vệ (khớp đúng enum BE thật V52AcademicPortalService.cs:247)
  ELIGIBLE: 'Đủ điều kiện',
  NOT_ELIGIBLE: 'Chưa đủ điều kiện',
  INELIGIBLE: 'Chưa đủ điều kiện',
  SECOND_DEFENSE: 'Bảo vệ lần 2',
  PENDING: 'Chờ xử lý',

  // Trạng thái Đánh giá chéo nội bộ (Box Voting Mốc 4)
  SCHEDULED: 'Chưa mở',
  EXPIRED: 'Đã hết hạn',
  CLOSED: 'Đã hoàn tất',
  CLOSED_BY_OVERRIDE: 'Đã đóng ngoại lệ',
  EXEMPT: 'Miễn đánh giá chéo',

  // Nhãn AI rà soát cấu trúc tài liệu trung tính (0 nhãn PASS/READY)
  COMPLETE_SECTION: 'Đầy đủ mục',
  NEEDS_REVIEW: 'Cần rà soát thêm',
  NOT_FOUND: 'Chưa thấy',

  // Nhóm ngành & Vai trò học thuật
  IT_ONLY: 'Đơn ngành CNTT',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành CNTT – Marketing',
  SINGLE_MAJOR: 'Đơn ngành',
  INTERDISCIPLINARY: 'Liên ngành',
  DISCIPLINE_MENTOR: 'Cố vấn chuyên ngành',
  PRIMARY_SUPERVISOR: 'GVHD chính',
  CO_SUPERVISOR: 'Giảng viên đồng hướng dẫn',
}

/** Nhãn trạng thái riêng cho Bàn giao cuối kỳ (phân biệt LOCKED = "Đã xác nhận bản cuối" với Chặng/Gantt "Chưa mở"). */
export const V5_FINAL_SUBMISSION_LABELS: Record<string, string> = {
  OPEN: 'Đang soạn thảo',
  PENDING_MENTOR_CHECK: 'Chờ Cố vấn chuyên ngành kiểm tra',
  PENDING_SUPERVISOR_LOCK: 'Chờ GVHD chính xác nhận',
  LOCKED: 'Đã xác nhận bản cuối',
  REOPENED: 'Đã mở lại chỉnh sửa',
}

/** Tra cứu nhãn tiếng Việt riêng cho trạng thái Bàn giao cuối kỳ (Final Submission). */
export function finalSubmissionStatusLabel(code: string | null | undefined, fallback = 'Chưa có'): string {
  if (!code) return fallback
  const trimmed = code.trim()
  if (!trimmed) return fallback
  const upper = trimmed.toUpperCase()
  return V5_FINAL_SUBMISSION_LABELS[upper] ?? V5_LABELS[trimmed] ?? V5_LABELS[upper] ?? fallback
}

/** Tra cứu nhãn tiếng Việt chuẩn V5.2 theo mã trạng thái; luôn ưu tiên không để lộ mã thô. */
export function v5Label(code: string | null | undefined, fallback = 'Chưa xác định'): string {
  if (!code) return fallback
  const trimmed = code.trim()
  if (!trimmed) return fallback
  return V5_LABELS[trimmed] ?? V5_LABELS[trimmed.toUpperCase()] ?? fallback
}

/** Loại bỏ chuỗi lặp múi giờ kỹ thuật thừa trên thẻ chỉ số tổng quan. */
export function compactStatCaption(caption: string | undefined): string | undefined {
  if (!caption) return undefined
  return caption
    .replace(/\s*\(?(?:UTC\+0?7(?::00)?|GMT\+0?7(?::00)?|Asia\/Ho_Chi_Minh)\)?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

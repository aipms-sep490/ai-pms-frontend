import { httpDelete, httpGet, httpPatch, httpPost, httpPut } from '../http/http-client'

export interface ProjectLabelDto {
  id: number
  projectId: number
  slug: string
  name: string
  colorHex: string
  description?: string | null
  isSystem: boolean
}

export interface SaveProjectLabelRequest {
  slug: string
  name: string
  colorHex: string
  description?: string | null
}

export interface UpdateTaskTaxonomyRequest {
  taskCategory?: string | null
  disciplineSubStatus?: string | null
  handoffFlag?: string | null
  labels?: string[] | null
  primaryMajorId?: number | null
  concurrencyToken?: string | null
}

export interface TaskTaxonomyStateDto {
  taskId: number
  taskCategory: string
  disciplineSubStatus?: string | null
  handoffFlag: string
  handoffFlaggedAt?: string | null
  labels: string[]
  concurrencyToken: string
}

export const PROJECT_LABEL_VI_MAP: Record<string, string> = {
  backend: 'Hệ thống (Backend)',
  frontend: 'Giao diện (Frontend)',
  bug: 'Lỗi cần sửa',
  documentation: 'Tài liệu',
  testing: 'Kiểm thử',
  design: 'Thiết kế UI/UX',
  marketing: 'Marketing',
  integration: 'Tích hợp liên ngành',
  urgent: 'Khẩn cấp',
  research: 'Nghiên cứu',
  feature: 'Tính năng mới',
  refactor: 'Tối ưu mã nguồn',
  devops: 'Triển khai / DevOps',
  security: 'Bảo mật',
  content: 'Nội dung truyền thông',
  analytics: 'Phân tích dữ liệu',
}

export function localizeProjectLabelName(slug: string, name?: string | null): string {
  const key = slug.trim().toLowerCase()
  if (PROJECT_LABEL_VI_MAP[key]) return PROJECT_LABEL_VI_MAP[key]
  const rawName = (name ?? '').trim()
  const byName = PROJECT_LABEL_VI_MAP[rawName.toLowerCase()]
  if (byName) return byName
  return rawName || slug
}

export const TASK_CATEGORY_VI_MAP: Record<string, string> = {
  'Requirement/SRS': 'Phân tích yêu cầu / SRS',
  'Architecture/DB': 'Kiến trúc hệ thống & CSDL',
  'UI/UX Design': 'Thiết kế giao diện UI/UX',
  Frontend: 'Phát triển Frontend',
  Backend: 'Phát triển Backend',
  'Integration/External API': 'Tích hợp API ngoài',
  'Testing/QA': 'Kiểm thử & Đảm bảo chất lượng',
  'Fix Bug/Refactor': 'Sửa lỗi & Tối ưu mã',
  'DevOps/Deploy': 'Triển khai & Vận hành (DevOps)',
  'Market Research': 'Nghiên cứu thị trường',
  'Strategy & STP': 'Chiến lược & STP',
  'Content & Copy': 'Nội dung & Biên tập',
  'Creative/Visual': 'Sáng tạo hình ảnh',
  'Campaign/Channel': 'Chiến dịch & Kênh truyền thông',
  'Budget & Media': 'Ngân sách & Media',
  'Analytics & Report': 'Phân tích & Báo cáo số liệu',
  'Revision/Brand Fix': 'Chỉnh sửa theo nhận diện thương hiệu',
  'Product-Market Align': 'Đồng bộ Sản phẩm – Thị trường',
  'Landing & Conversion': 'Trang đích & Chuyển đổi',
  'Event & Tracking Spec': 'Đặc tả sự kiện & Đo lường',
  'Pilot & A/B Experiment': 'Thử nghiệm Pilot & A/B',
  'Joint Demo & Pitch': 'Demo chung & Thuyết trình',
}

export function localizeTaskCategory(value: string): string {
  return TASK_CATEGORY_VI_MAP[value] ?? value
}

export const TASK_CATEGORY_GROUPS: Array<{ group: string; options: string[] }> = [
  {
    group: 'Kỹ thuật / IT',
    options: [
      'Requirement/SRS',
      'Architecture/DB',
      'UI/UX Design',
      'Frontend',
      'Backend',
      'Integration/External API',
      'Testing/QA',
      'Fix Bug/Refactor',
      'DevOps/Deploy',
    ],
  },
  {
    group: 'Marketing / Kinh doanh',
    options: [
      'Market Research',
      'Strategy & STP',
      'Content & Copy',
      'Creative/Visual',
      'Campaign/Channel',
      'Budget & Media',
      'Analytics & Report',
      'Revision/Brand Fix',
    ],
  },
  {
    group: 'Liên ngành (IT ↔ MKT)',
    options: [
      'Product-Market Align',
      'Landing & Conversion',
      'Event & Tracking Spec',
      'Pilot & A/B Experiment',
      'Joint Demo & Pitch',
    ],
  },
]

export const TASK_SUB_STATUS_GROUPS: Array<{ group: string; options: Array<{ value: string; label: string }> }> = [
  {
    group: 'Trạng thái chuyên môn IT',
    options: [
      { value: 'CODING', label: 'Đang lập trình (CODING)' },
      { value: 'PR_OPENED', label: 'Đã mở PR (PR_OPENED)' },
      { value: 'QA_TESTING', label: 'Đang kiểm thử (QA_TESTING)' },
      { value: 'BUG_RETURNED', label: 'Trả lỗi cần sửa (BUG_RETURNED)' },
      { value: 'MERGED_DEPLOYED', label: 'Đã merge/deploy (MERGED_DEPLOYED)' },
    ],
  },
  {
    group: 'Trạng thái chuyên môn MKT',
    options: [
      { value: 'DRAFTING', label: 'Đang soạn thảo (DRAFTING)' },
      { value: 'INTERNAL_REVIEW', label: 'Rà soát nội bộ (INTERNAL_REVIEW)' },
      { value: 'MENTOR_BRAND_REVIEW', label: 'Chờ Mentor duyệt (MENTOR_BRAND_REVIEW)' },
      { value: 'REVISION_NEEDED', label: 'Cần chỉnh sửa (REVISION_NEEDED)' },
      { value: 'SCHEDULED_LIVE', label: 'Đã lên lịch phát hành (SCHEDULED_LIVE)' },
      { value: 'MEASURED', label: 'Đã đo lường hiệu quả (MEASURED)' },
    ],
  },
]

export const HANDOFF_FLAG_OPTIONS: Array<{ value: 'NONE' | 'WAITING_FOR_IT' | 'WAITING_FOR_MKT'; label: string; shortLabel: string }> = [
  { value: 'NONE', label: 'Không chờ bàn giao', shortLabel: '' },
  { value: 'WAITING_FOR_IT', label: 'Chờ đầu ra từ nhánh IT (WAITING_FOR_IT)', shortLabel: 'Chờ IT' },
  { value: 'WAITING_FOR_MKT', label: 'Chờ đầu ra từ nhánh MKT (WAITING_FOR_MKT)', shortLabel: 'Chờ MKT' },
]

export function handoffFlagShortLabel(flag?: string | null): string | null {
  if (!flag || flag === 'NONE') return null
  if (flag === 'WAITING_FOR_IT') return 'Chờ IT'
  if (flag === 'WAITING_FOR_MKT') return 'Chờ MKT'
  return flag
}

export const listProjectLabels = (projectId: number, signal?: AbortSignal) =>
  httpGet<ProjectLabelDto[]>(`/projects/${projectId}/labels`, signal)

export const createProjectLabel = (projectId: number, payload: SaveProjectLabelRequest) =>
  httpPost<ProjectLabelDto, SaveProjectLabelRequest>(`/projects/${projectId}/labels`, payload)

export const updateProjectLabel = (projectId: number, labelId: number, payload: SaveProjectLabelRequest) =>
  httpPut<ProjectLabelDto, SaveProjectLabelRequest>(`/projects/${projectId}/labels/${labelId}`, payload)

export const deleteProjectLabel = (projectId: number, labelId: number) =>
  httpDelete(`/projects/${projectId}/labels/${labelId}`)

export const updateTaskTaxonomy = (taskId: number, payload: UpdateTaskTaxonomyRequest) =>
  httpPatch<TaskTaxonomyStateDto, UpdateTaskTaxonomyRequest>(`/tasks/${taskId}/taxonomy`, payload)

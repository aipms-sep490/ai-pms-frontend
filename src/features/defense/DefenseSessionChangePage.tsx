import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'

export function DefenseSessionChangePage() {
  return (
    <WorkspacePage
      title="Đổi lịch phiên bảo vệ"
      eyebrow="AI-PMS V5.2 · FPTU"
      description="Yêu cầu đổi lịch bảo vệ chính thức được xử lý trực tiếp tại Phòng Khảo thí."
    >
      <InlineAlert tone="info" title="Tính năng Khảo thí V4 đã được ngắt theo chuẩn V5.2">
        Vui lòng sử dụng quy trình Lịch Review Chặng 1–3 hoặc Đề xuất Đa Hội đồng V5.2.
      </InlineAlert>
    </WorkspacePage>
  )
}

import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'

export function DefenseSessionChangePage() {
  return (
    <WorkspacePage
      title="Đổi lịch phiên bảo vệ"
      eyebrow="AI-PMS V5.2 · Đại học FPT"
      description="Yêu cầu đổi lịch bảo vệ chính thức được xử lý trực tiếp tại Phòng Khảo thí."
    >
      <InlineAlert tone="info">
        <p className="font-semibold">Quy trình điều phối lịch bảo vệ đã chuyển sang chuẩn mới</p>
        <p className="mt-1">
          Vui lòng sử dụng <strong>Lịch Review Chặng 1–3</strong> hoặc <strong>Đề xuất Đa Hội đồng</strong> để cập nhật và gửi danh sách.
        </p>
      </InlineAlert>
    </WorkspacePage>
  )
}

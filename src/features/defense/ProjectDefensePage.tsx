import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'

function DecommissionedDefenseNotice({ title }: { title: string }) {
  return (
    <WorkspacePage
      title={title}
      eyebrow="AI-PMS V5.2 · FPTU"
      description="Lịch bảo vệ chính thức và chấm điểm bảo vệ được vận hành tại hệ thống Khảo thí của Trường."
    >
      <InlineAlert tone="info" title="Tính năng Khảo thí V4 đã được ngắt theo chuẩn V5.2">
        Khoa vui lòng lập <strong>Đề xuất Đa Hội đồng</strong> và xuất Excel 3 sheet gửi Phòng Khảo thí tại mục Đề xuất Đa Hội đồng.
      </InlineAlert>
    </WorkspacePage>
  )
}

export function ProjectDefensePage() {
  return <DecommissionedDefenseNotice title="Lịch bảo vệ đồ án" />
}

export function ProjectDefenseManagementPage() {
  return <DecommissionedDefenseNotice title="Quản lý phiên bảo vệ" />
}

import { WorkspacePage } from '../../components/ui/WorkspacePage'
import { InlineAlert } from '../../components/ui/InlineAlert'

/** Retained pure helpers for calendar / room-formatting consumers across merge boundaries. */
export const formatRange = (start: string, end: string) => {
  const startDate = new Date(start)
  if (Number.isNaN(startDate.getTime())) return start
  const dayPart = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(startDate)
  const startTime = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(startDate)
  const endDate = new Date(end)
  const endTime = !Number.isNaN(endDate.getTime())
    ? new Intl.DateTimeFormat('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(endDate)
    : null
  return `${dayPart} · ${startTime}${endTime ? `–${endTime}` : ''}`
}

export function normalizeDefenseRoom(room: string): string {
  return room.trim().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').toUpperCase()
}

function DecommissionedDefenseNotice({ title }: { title: string }) {
  return (
    <WorkspacePage
      title={title}
      eyebrow="AI-PMS V5.2 · Đại học FPT"
      description="Lịch bảo vệ chính thức và chấm điểm bảo vệ được vận hành tại hệ thống Khảo thí của Trường."
    >
      <InlineAlert tone="info">
        <p className="font-semibold">Tính năng Khảo thí cũ đã được chuyển đổi theo quy chuẩn vận hành mới</p>
        <p className="mt-1">
          Khoa vui lòng lập <strong>Đề xuất Đa Hội đồng</strong> và xuất file <strong>Excel 3 sheet</strong> gửi Phòng Khảo thí tại mục Đề xuất Đa Hội đồng.
        </p>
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

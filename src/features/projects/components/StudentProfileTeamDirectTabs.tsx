import { useLocation } from 'react-router-dom'
import { env } from '../../../app/config/env'
import { SubnavLinkTabs } from '../../../components/ui/SubnavTabs'

/**
 * Shared link bar mounted on direct routes (/projects/lifecycle, /team, /project/agreement)
 * so students stay synchronized with the unified 4-tab "Nhóm, Hồ sơ & Cam kết" hub.
 */
export function StudentProfileTeamDirectTabs() {
  const { pathname } = useLocation()
  const items = [
    { id: 'lifecycle', label: 'Hồ sơ đồ án', to: '/projects/lifecycle', icon: 'badge', active: pathname === '/projects/lifecycle' },
    { id: 'team', label: 'Thành viên nhóm', to: '/team', icon: 'groups', active: pathname === '/team' || pathname === '/team/create' },
    ...(env.workingAgreementEnabled
      ? [{ id: 'agreement', label: 'Cam kết nhóm', to: '/project/agreement', icon: 'handshake', active: pathname === '/project/agreement' }]
      : []),
    { id: 'topics-periods', label: 'Đề tài & Kỳ đăng ký', to: '/project/profile-team?tab=topics-periods', icon: 'lightbulb', active: false },
  ]
  return <SubnavLinkTabs items={items} ariaLabel="Khu vực Nhóm, Hồ sơ & Cam kết" />
}

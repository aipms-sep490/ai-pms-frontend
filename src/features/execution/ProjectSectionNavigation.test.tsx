import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ExecutionAccessProvider } from './context/ExecutionAccessProvider'
import { ProjectSectionNavigation } from './ProjectSectionNavigation'

afterEach(cleanup)
function page(actor: 'mentor' | 'supervisor', path: string) {
  const routeBase = actor === 'mentor' ? '/mentor/projects/2/majors/3' : '/supervisor/projects/2'
  render(<MemoryRouter initialEntries={[routeBase + path]}><ExecutionAccessProvider value={{ project: { id: 2, title: 'Đồ án', code: 'P2' } as never, supervisor: { majorId: 3 } as never, actor, canManageStructure: false, routeBase }}><ProjectSectionNavigation /></ExecutionAccessProvider></MemoryRouter>)
}
it('renders 6 flat primary tabs and highlights both primary group and sub-tab for a detail page', () => {
  page('supervisor', '/meetings/4')
  const primaryLinks = screen.getByRole('navigation', { name: 'Chuyển khu vực trong đồ án' }).querySelectorAll('a')
  expect(primaryLinks).toHaveLength(6)
  expect(screen.getByRole('link', { name: 'Báo cáo & Họp' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Lịch họp' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Báo cáo tuần' }).getAttribute('href')).toBe('/supervisor/projects/2/reports')
  expect(screen.getByRole('link', { name: 'Đóng góp & Bàn giao' }).getAttribute('href')).toBe('/supervisor/projects/2/final-submission')
})

it('shows Kết quả FAP sub-tab for supervisor on final-submission and hides it for mentor', () => {
  page('supervisor', '/final-submission')
  expect(screen.getByRole('link', { name: 'Bàn giao cuối' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Đóng góp' }).getAttribute('href')).toBe('/supervisor/projects/2/contributions')
  expect(screen.getByRole('link', { name: 'Đánh giá chéo' }).getAttribute('href')).toBe('/supervisor/projects/2/peer-contribution')
  expect(screen.getByRole('link', { name: 'Kết quả FAP' }).getAttribute('href')).toBe('/supervisor/projects/2/result')
  cleanup()

  page('mentor', '/final-submission')
  expect(screen.getByRole('link', { name: 'Bàn giao cuối' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/final-submission')
  expect(screen.getByRole('link', { name: 'Đóng góp' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/contributions')
  expect(screen.getByRole('link', { name: 'Đánh giá chéo' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/peer-contribution')
  expect(screen.queryByRole('link', { name: 'Kết quả FAP' })).toBeNull()
})

it('keeps the mentor major scope across all 6 tabs without exposing dead /mentor-notes areas', () => {
  page('mentor', '/tasks/9')
  const primaryLinks = screen.getByRole('navigation', { name: 'Chuyển khu vực trong đồ án' }).querySelectorAll('a')
  expect(primaryLinks).toHaveLength(6)
  expect(screen.getByRole('link', { name: 'Công việc & Tiến độ' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Công việc' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Báo cáo & Họp' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/reports')
  expect(screen.getByRole('link', { name: 'Chặng 1–3 & Góp ý' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/review-gates')
  expect(screen.getByRole('link', { name: 'Tài liệu & Tiêu chí' }).getAttribute('href')).toBe('/mentor/projects/2/majors/3/deliverables')
  expect(screen.queryByRole('link', { name: /Nhận xét chuyên ngành/ })).toBeNull()
})

it('does not crowd the video room with project navigation', () => {
  page('supervisor', '/meetings/4/video')
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('selects the active sub-section of a detail route and switches inside the same mentor scope', () => {
  page('mentor', '/tasks/9')
  const selector = screen.getByRole('combobox', { name: 'Khu vực đồ án' }) as HTMLSelectElement
  expect(selector.value).toBe('tasks')
  fireEvent.change(selector, { target: { value: 'reports' } })
  expect(screen.getByRole('link', { name: 'Báo cáo & Họp' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Báo cáo tuần' }).getAttribute('aria-current')).toBe('page')
  expect(selector.value).toBe('reports')
})

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as labelApi from '../../../services/api/project-labels.api'
import type { TaskDto } from '../../../types/backend'
import { TaskTaxonomyPanel } from './TaskTaxonomyPanel'

vi.mock('../../../services/api/project-labels.api', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../services/api/project-labels.api')>()
  return {
    ...actual,
    listProjectLabels: vi.fn(),
    createProjectLabel: vi.fn(),
    updateProjectLabel: vi.fn(),
    deleteProjectLabel: vi.fn(),
    updateTaskTaxonomy: vi.fn(),
  }
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const baseTask = {
  id: 50,
  projectId: 9,
  title: 'Thiết kế API',
  status: 'IN_PROGRESS',
  priority: 'HIGH',
  taskCategory: 'Backend',
  disciplineSubStatus: 'CODING',
  handoffFlag: 'NONE',
  labels: ['hotfix-g2'],
  concurrencyToken: 'tok-50',
} as unknown as TaskDto

describe('TaskTaxonomyPanel label CRUD & validation (CL-03)', () => {
  it('shows inline Vietnamese error when label name normalizes to an empty slug instead of silently returning', async () => {
    vi.mocked(labelApi.listProjectLabels).mockResolvedValue([])

    render(<TaskTaxonomyPanel projectId={9} task={baseTask} canEdit canEditCatalog onUpdated={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Quản lý nhãn' }))
    fireEvent.change(screen.getByLabelText('Tên nhãn mới'), { target: { value: '!!!@@@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nhãn' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText(/Tên nhãn không hợp lệ/)).toBeTruthy()
    expect(labelApi.createProjectLabel).not.toHaveBeenCalled()
  })

  it('supports inline rename (updateProjectLabel) and delete (deleteProjectLabel) for custom labels while protecting system labels', async () => {
    vi.mocked(labelApi.listProjectLabels).mockResolvedValue([
      { id: 1, projectId: 9, slug: 'system-core', name: 'System Core', colorHex: '#2563EB', isSystem: true },
      { id: 2, projectId: 9, slug: 'hotfix-g2', name: 'Hotfix G2', colorHex: '#DC2626', isSystem: false },
    ])
    vi.mocked(labelApi.updateProjectLabel).mockResolvedValue({
      id: 2,
      projectId: 9,
      slug: 'hotfix-g2-urgent',
      name: 'Hotfix G2 Urgent',
      colorHex: '#16A34A',
      isSystem: false,
    })
    vi.mocked(labelApi.deleteProjectLabel).mockResolvedValue(undefined)

    render(<TaskTaxonomyPanel projectId={9} task={baseTask} canEdit canEditCatalog onUpdated={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Quản lý nhãn' }))
    const labelList = await screen.findByRole('list', { name: 'Danh sách nhãn dự án' })
    expect(within(labelList).getByText('Hotfix G2')).toBeTruthy()

    // System label must NOT expose Edit or Delete buttons
    expect(screen.queryByLabelText('Sửa nhãn System Core')).toBeNull()
    expect(screen.queryByLabelText('Xóa nhãn System Core')).toBeNull()

    // Inline edit custom label
    fireEvent.click(screen.getByLabelText('Sửa nhãn Hotfix G2'))
    fireEvent.change(screen.getByLabelText('Đổi tên nhãn Hotfix G2'), { target: { value: 'Hotfix G2 Urgent' } })
    fireEvent.change(screen.getByLabelText('Đổi màu nhãn Hotfix G2'), { target: { value: '#16a34a' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }))

    await waitFor(() => {
      expect(labelApi.updateProjectLabel).toHaveBeenCalledWith(9, 2, {
        slug: 'hotfix-g2-urgent',
        name: 'Hotfix G2 Urgent',
        colorHex: '#16a34a',
        description: null,
      })
    })
    expect(await screen.findByText('Đã cập nhật nhãn "Hotfix G2 Urgent".')).toBeTruthy()

    // Delete custom label
    fireEvent.click(screen.getByLabelText('Xóa nhãn Hotfix G2 Urgent'))
    await waitFor(() => {
      expect(labelApi.deleteProjectLabel).toHaveBeenCalledWith(9, 2)
    })
    expect(await screen.findByText('Đã xóa nhãn "Hotfix G2 Urgent".')).toBeTruthy()
    expect(screen.queryByText('Hotfix G2 Urgent')).toBeNull()
  })
})

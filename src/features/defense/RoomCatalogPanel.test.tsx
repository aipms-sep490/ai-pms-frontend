import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HttpError } from '../../services/http/http-client'
import { RoomCatalogPanel } from './RoomCatalogPanel'
import * as api from './defense-api'

vi.mock('./defense-api', () => ({ createRoom: vi.fn(), updateRoom: vi.fn(), deactivateRoom: vi.fn(), getRooms: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const room: api.RoomDto = { id: 7, code: 'A-201', building: 'A', floor: 2, capacity: 40, status: 'ACTIVE', concurrencyToken: 'old' }

it('saves an edited room with its token and checks the catalog readback', async () => {
  vi.mocked(api.updateRoom).mockResolvedValue({ ...room, capacity: 45, concurrencyToken: 'new' })
  vi.mocked(api.getRooms).mockResolvedValue([{ ...room, capacity: 45, concurrencyToken: 'new' }])
  const changed = vi.fn()
  render(<RoomCatalogPanel rooms={[room]} onChanged={changed} />)
  fireEvent.click(screen.getByRole('button', { name: 'Quản lý phòng' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
  fireEvent.change(screen.getByLabelText('Sức chứa'), { target: { value: '45' } })
  fireEvent.click(screen.getByRole('button', { name: 'Lưu phòng' }))
  await waitFor(() => expect(api.updateRoom).toHaveBeenCalledWith(7, expect.objectContaining({ capacity: 45, concurrencyToken: 'old' })))
  expect(await screen.findByText(/Đã xác minh phòng A-201/)).toBeTruthy()
  expect(changed).toHaveBeenCalledOnce()
})

it('preserves the room draft when the backend rejects a stale token', async () => {
  vi.mocked(api.updateRoom).mockRejectedValue(new HttpError('ROOM_STALE', 409))
  render(<RoomCatalogPanel rooms={[room]} onChanged={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Quản lý phòng' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
  fireEvent.change(screen.getByLabelText('Sức chứa'), { target: { value: '45' } })
  fireEvent.click(screen.getByRole('button', { name: 'Lưu phòng' }))
  expect(await screen.findByText(/Phòng hoặc lịch đã thay đổi/)).toBeTruthy()
  expect((screen.getByLabelText('Sức chứa') as HTMLInputElement).value).toBe('45')
})

it('supports GENERAL cluster and interactive equipment chip selector synced to equipmentTags and equipmentTagsJson', async () => {
  const created: api.RoomDto = {
    id: 9,
    code: 'B-305',
    building: 'B',
    floor: 3,
    capacity: 35,
    status: 'ACTIVE',
    concurrencyToken: 'tok-9',
    roomClusterType: 'GENERAL',
    equipmentTags: ['Máy chiếu', 'HDMI', 'Bảng trắng'],
    equipmentTagsJson: JSON.stringify(['Máy chiếu', 'HDMI', 'Bảng trắng']),
  }
  vi.mocked(api.createRoom).mockResolvedValue(created)
  vi.mocked(api.getRooms).mockResolvedValue([created])
  const changed = vi.fn()
  render(<RoomCatalogPanel rooms={[]} onChanged={changed} />)

  fireEvent.click(screen.getByRole('button', { name: 'Quản lý phòng' }))
  fireEvent.change(screen.getByLabelText('Mã phòng'), { target: { value: 'B-305' } })
  fireEvent.change(screen.getByLabelText('Tòa nhà'), { target: { value: 'B' } })
  fireEvent.change(screen.getByLabelText('Tầng'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Sức chứa'), { target: { value: '35' } })
  fireEvent.change(screen.getByLabelText('Cụm chuyên môn phòng (V4)'), { target: { value: 'GENERAL' } })

  fireEvent.click(screen.getByRole('button', { name: '+ Máy chiếu' }))
  fireEvent.click(screen.getByRole('button', { name: '+ HDMI' }))
  fireEvent.click(screen.getByRole('button', { name: '+ Loa/Mic' }))
  fireEvent.click(screen.getByRole('button', { name: 'Xóa thiết bị Loa/Mic' }))

  fireEvent.change(screen.getByLabelText('Thêm thiết bị tùy chỉnh'), { target: { value: 'Bảng trắng' } })
  fireEvent.click(screen.getByRole('button', { name: 'Thêm thiết bị' }))
  fireEvent.click(screen.getByRole('button', { name: 'Tạo phòng' }))

  await waitFor(() => expect(api.createRoom).toHaveBeenCalledWith(expect.objectContaining({
    code: 'B-305',
    roomClusterType: 'GENERAL',
    equipmentTags: ['Máy chiếu', 'HDMI', 'Bảng trắng'],
    equipmentTagsJson: JSON.stringify(['Máy chiếu', 'HDMI', 'Bảng trắng']),
  })))
  expect(await screen.findByText(/Đã xác minh phòng B-305/)).toBeTruthy()
  expect(changed).toHaveBeenCalledOnce()
})

it('flags uncertain state when post-save readback mismatches roomClusterType or equipmentTags', async () => {
  const saved: api.RoomDto = {
    ...room,
    roomClusterType: 'GENERAL',
    equipmentTags: ['Máy chiếu'],
    equipmentTagsJson: JSON.stringify(['Máy chiếu']),
    concurrencyToken: 'tok-2',
  }
  vi.mocked(api.updateRoom).mockResolvedValue(saved)
  vi.mocked(api.getRooms).mockResolvedValue([{ ...saved, roomClusterType: 'IT' }])
  render(<RoomCatalogPanel rooms={[room]} onChanged={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: 'Quản lý phòng' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
  fireEvent.change(screen.getByLabelText('Cụm chuyên môn phòng (V4)'), { target: { value: 'GENERAL' } })
  fireEvent.click(screen.getByRole('button', { name: '+ Máy chiếu' }))
  fireEvent.click(screen.getByRole('button', { name: 'Lưu phòng' }))

  expect(await screen.findByText(/chưa xác minh được danh mục/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Tải lại danh mục' })).toBeTruthy()
})

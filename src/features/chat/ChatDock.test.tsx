import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatDock } from './ChatDock'
import {
  chatDockExpandedEvent,
  chatDockOpenEvent,
  chatDockStateRequestEvent,
  chatDockToggleEvent,
  floatingPanelEvent,
} from '../ai/assistant-dock-events'

const mocks = vi.hoisted(() => ({ count: 0, denied: false, session: { user: { id: 1 } } as { user: { id: number } } | null }))
vi.mock('../../app/config/env', () => ({ env: { chatEnabled: true, isMockMode: false } }))
vi.mock('../auth/context/useAuthSession', () => ({ useAuthSession: () => ({ session: mocks.session }) }))
vi.mock('./ChatProvider', () => ({ useChat: () => ({ unreadCount: mocks.count, unreadKnown: true, state: 'connected', chatDenied: mocks.denied }) }))
vi.mock('./ChatPage', () => ({ ChatConversations: ({ onOpen }: { onOpen: (room: { id: string }) => void }) => <button onClick={() => onOpen({ id: '9' })}>Phòng được phép</button> }))
vi.mock('./ChatThread', () => ({ ChatThread: ({ active, userId }: { active: boolean; userId: string }) => <label hidden={!active}>Bản nháp {userId}<input /></label> }))

beforeEach(() => {
  mocks.count = 0; mocks.denied = false; mocks.session = { user: { id: 1 } }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  Object.defineProperty(HTMLDialogElement.prototype, 'show', { configurable: true, value() { this.setAttribute('open', '') } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const tree = () => (
  <MemoryRouter initialEntries={['/profile']}>
    <button type="button" data-chat-trigger>Header chat trigger</button>
    <ChatDock />
  </MemoryRouter>
)

describe('ChatDock drawer', () => {
  it('keeps its launcher hidden by default and opens/minimizes via header events', () => {
    const states: boolean[] = []
    const record = (event: Event) => states.push((event as CustomEvent<boolean>).detail)
    window.addEventListener(chatDockExpandedEvent, record)
    try {
      const view = render(tree())
      expect(document.querySelector('.chat-launcher')).toBeNull()
      expect(states.at(-1)).toBe(false)

      fireEvent(window, new Event(chatDockOpenEvent))
      expect(states.at(-1)).toBe(true)
      expect(screen.getByRole('dialog')).toBeTruthy()

      fireEvent(window, new Event(chatDockStateRequestEvent))
      expect(states.at(-1)).toBe(true)

      fireEvent.click(screen.getByRole('button', { name: 'Thu nhỏ tin nhắn' }))
      expect(states.at(-1)).toBe(false)
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Header chat trigger' }))

      fireEvent(window, new Event(chatDockToggleEvent))
      expect(states.at(-1)).toBe(true)
      fireEvent.click(screen.getByRole('link', { name: 'Mở trang tin nhắn' }))
      expect(states.at(-1)).toBe(false)
      view.unmount()

      const reopened = render(tree())
      fireEvent(window, new Event(chatDockOpenEvent))
      reopened.unmount()
      expect(states.at(-1)).toBe(false)
    } finally {
      window.removeEventListener(chatDockExpandedEvent, record)
    }
  })

  it('minimizes open chat when the assistant opens and keeps closed chat closed', () => {
    render(tree())
    fireEvent(window, new CustomEvent(floatingPanelEvent, { detail: 'assistant' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent(window, new Event(chatDockOpenEvent))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent(window, new CustomEvent(floatingPanelEvent, { detail: 'assistant' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not mount or open after the server denies chat access', () => {
    mocks.denied = true
    render(tree())
    fireEvent(window, new Event(chatDockOpenEvent))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens without navigation, preserves draft when minimized, restores focus, and closes on Escape', () => {
    render(tree())
    fireEvent(window, new Event(chatDockOpenEvent))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Phòng được phép' }))
    fireEvent.change(screen.getByLabelText('Bản nháp 1'), { target: { value: 'Giữ nội dung' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thu nhỏ tin nhắn' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Header chat trigger' }))

    fireEvent(window, new Event(chatDockToggleEvent))
    expect((screen.getByLabelText('Bản nháp 1') as HTMLInputElement).value).toBe('Giữ nội dung')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('disposes a previous user conversation and drafts on account change or logout', () => {
    const mounted = render(tree())
    fireEvent(window, new Event(chatDockOpenEvent))
    fireEvent.click(screen.getByRole('button', { name: 'Phòng được phép' }))

    mocks.session = { user: { id: 2 } }
    mounted.rerender(tree())
    expect(screen.queryByLabelText('Bản nháp 1')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()

    mocks.session = null
    mounted.rerender(tree())
    fireEvent(window, new Event(chatDockOpenEvent))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the unread count on the revealed frog and opens the same chat drawer', () => {
    mocks.count = 3
    render(<MemoryRouter><ChatDock showLauncher /></MemoryRouter>)
    const button = screen.getByRole('button', { name: 'Mở tin nhắn, 3 tin chưa đọc' })
    expect(button.querySelector('img')?.getAttribute('src')).toBe('/aipms-chat-froggy.png')
    fireEvent.click(button)
    expect(screen.getByRole('dialog')).toBeTruthy()
    const headerImg = document.querySelector('.chat-dock-toolbar img.chat-mascot--header') as HTMLImageElement
    expect(headerImg).toBeTruthy()
    expect(headerImg.getAttribute('src')).toBe('/aipms-chat-froggy.png')
  })
})

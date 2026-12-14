import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatMessageLiveCards } from './ChatMessageLiveCards'

afterEach(cleanup)

describe('ChatMessageLiveCards (V5.3 Pillar 2)', () => {
  it('renders TASK, DECISION, and TASK_EVIDENCE pills with live statuses and click callbacks', () => {
    const onOpenTask = vi.fn()
    const onOpenDecisions = vi.fn()

    render(
      <ChatMessageLiveCards
        links={[
          { id: 1, linkType: 'TASK', targetId: 12, secondaryTaskId: null, targetLabel: 'API V5.3', liveStatus: 'DONE', targetCode: 'TASK-12' },
          { id: 2, linkType: 'DECISION', targetId: 5, secondaryTaskId: null, targetLabel: 'Dùng pdfjs', liveStatus: 'RECORDED', targetCode: 'DEC-5' },
          { id: 3, linkType: 'TASK_EVIDENCE', targetId: 99, secondaryTaskId: 12, targetLabel: 'screen.png', liveStatus: 'DONE', targetCode: 'TASK-12' },
        ]}
        onOpenTask={onOpenTask}
        onOpenDecisions={onOpenDecisions}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /TASK-12 · Hoàn thành ✓/ }))
    expect(onOpenTask).toHaveBeenCalledWith(12)

    fireEvent.click(screen.getByRole('button', { name: /Đã chốt vào Sổ Quyết định/ }))
    expect(onOpenDecisions).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Đã gắn minh chứng cho TASK-12/ }))
    expect(onOpenTask).toHaveBeenCalledTimes(2)
  })
})

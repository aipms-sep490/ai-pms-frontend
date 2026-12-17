import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthSessionContext, type AuthSessionContextValue } from '../../features/auth/context/auth-session-context'
import { ExecutionAccessContext, type ExecutionAccess } from '../../features/execution/context/ExecutionAccessContext'
import type { DocumentAnnotationDto } from '../../services/api/document-annotations.api'
import { AnnotationSidebarPanel } from './AnnotationSidebarPanel'

const sampleAnnotation: DocumentAnnotationDto = {
  id: 10,
  projectId: 25,
  targetType: 'PROJECT_FILE',
  targetId: 40,
  gateCode: null,
  fileVersion: 1,
  fileSha256: 'abc123',
  targetMajorId: 3,
  authorUserId: 9,
  authorName: 'TS. Nguyễn Văn A',
  authorRole: 'DISCIPLINE_MENTOR',
  pageNumber: 2,
  anchorType: 'TEXT_HIGHLIGHT',
  rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05 }],
  quoteText: 'Sample quote',
  severity: 'MUST_FIX',
  rubricCriterionId: null,
  commentBody: 'Cần bổ sung dẫn chứng thực nghiệm.',
  visibility: 'PUBLISHED',
  status: 'OPEN',
  resolutionNote: null,
  resolvedBy: null,
  resolvedByName: null,
  resolvedAt: null,
  verifiedBy: null,
  verifiedByName: null,
  verifiedAt: null,
  linkedTaskId: 88,
  publishedAt: '2026-12-16T08:00:00Z',
  createdAt: '2026-12-16T08:00:00Z',
  updatedAt: '2026-12-16T08:00:00Z',
  concurrencyToken: 'tok-1',
  replies: [],
}

afterEach(cleanup)

function renderSidebar({
  initialPath,
  routeBase,
  roles,
  isStudent,
}: {
  initialPath: string
  routeBase?: string
  roles: string[]
  isStudent: boolean
}) {
  const auth = { session: { user: { id: 9, roles } } } as unknown as AuthSessionContextValue
  const execution = routeBase
    ? ({ routeBase, actor: isStudent ? 'student' : routeBase.startsWith('/mentor/') ? 'mentor' : 'supervisor' } as unknown as ExecutionAccess)
    : null

  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthSessionContext.Provider value={auth}>
        <ExecutionAccessContext.Provider value={execution}>
          <AnnotationSidebarPanel
            projectId={25}
            targetType="PROJECT_FILE"
            targetId={40}
            fileVersion={1}
            canAnnotate={!isStudent}
            isStudent={isStudent}
            currentUserId={9}
            annotations={[sampleAnnotation]}
            draftCount={0}
            revisionChecklist={null}
            activeAnnotationId={null}
            onSelectAnnotation={vi.fn()}
            onRefresh={vi.fn()}
          />
        </ExecutionAccessContext.Provider>
      </AuthSessionContext.Provider>
    </MemoryRouter>,
  )
}

describe('AnnotationSidebarPanel role-aware task detail links (T12)', () => {
  it('links Student to /project/tasks?taskDetail=88', () => {
    renderSidebar({ initialPath: '/project/files', routeBase: '/project', roles: ['STUDENT'], isStudent: true })
    expect(screen.getByRole('link', { name: /TASK-88/ }).getAttribute('href')).toBe('/project/tasks?taskDetail=88')
  })

  it('links Discipline Mentor to /mentor/projects/25/majors/3/tasks?taskDetail=88', () => {
    renderSidebar({
      initialPath: '/mentor/projects/25/majors/3/files',
      routeBase: '/mentor/projects/25/majors/3',
      roles: ['LECTURER'],
      isStudent: false,
    })
    expect(screen.getByRole('link', { name: /TASK-88/ }).getAttribute('href')).toBe('/mentor/projects/25/majors/3/tasks?taskDetail=88')
  })

  it('links Primary Supervisor to /supervisor/projects/25/tasks?taskDetail=88', () => {
    renderSidebar({
      initialPath: '/supervisor/projects/25/files',
      routeBase: '/supervisor/projects/25',
      roles: ['LECTURER'],
      isStudent: false,
    })
    expect(screen.getByRole('link', { name: /TASK-88/ }).getAttribute('href')).toBe('/supervisor/projects/25/tasks?taskDetail=88')
  })

  it('falls back to /supervisor/projects/25/tasks?taskDetail=88 for Lecturer outside execution provider', () => {
    renderSidebar({
      initialPath: '/lecturer/stage-reviews',
      roles: ['LECTURER'],
      isStudent: false,
    })
    expect(screen.getByRole('link', { name: /TASK-88/ }).getAttribute('href')).toBe('/supervisor/projects/25/tasks?taskDetail=88')
  })
})

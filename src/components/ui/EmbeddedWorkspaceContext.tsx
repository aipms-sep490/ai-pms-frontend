import { createContext, useContext, type ReactNode } from 'react'

const EmbeddedWorkspaceContext = createContext(false)

/**
 * Suppresses duplicate outer H1 page headers when an existing WorkspacePage / ExecutionPage
 * is rendered inside a parent tabbed wrapper, keeping action controls and body intact.
 */
export function EmbeddedWorkspaceProvider({
  embedded = true,
  children,
}: {
  embedded?: boolean
  children: ReactNode
}) {
  return (
    <EmbeddedWorkspaceContext.Provider value={embedded}>
      {children}
    </EmbeddedWorkspaceContext.Provider>
  )
}

export function useEmbeddedWorkspace(): boolean {
  return useContext(EmbeddedWorkspaceContext)
}

import React from 'react'
import type { ProjectEntry } from '../types.ts'
import { OrcaWorkspaceIde } from './OrcaWorkspaceIde.tsx'

export function ProjectGraphStudio({
  openProjectChat,
  openRightTab,
}: {
  openProjectChat?: (workspace: ProjectEntry | null) => void
  openRightTab?: (tabId: string) => void
}) {
  return <OrcaWorkspaceIde openProjectChat={openProjectChat} openRightTab={openRightTab} />
}

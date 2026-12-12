import { createContext, useContext } from 'react'
import type { Evaluation, Frame, Project, Scope } from '../engine/model.ts'
export const tabs = ['map', 'sources', 'investigate', 'time', 'stress'] as const
export type Tab = (typeof tabs)[number]
export type Modal =
  | 'formula'
  | 'import'
  | 'find'
  | 'settings'
  | 'guide'
  | 'project'
  | 'snapshot'
  | { doc: string; index?: number }
export type Workspace = {
  p: Project
  raw: Project
  scope: Scope
  base: Evaluation
  e: Evaluation
  focus: string
  root: string
  tab: Tab
  frozen: boolean
  stress: 'documents' | 'people'
  go: (tab: Tab) => void
  inspect: (id: string) => void
  select: (id: string) => void
  open: (m: Modal) => void
  close: () => void
  showSource: (id: string, index?: number) => void
  commit: (p: Project, remove?: boolean) => Promise<void>
  claimToCheck: string
  testClaim: (claim: string) => void
  toast: (msg: string) => void
  edit: (diff: Partial<Scope>) => void
  restore: (f?: Frame) => void
  mode: (m: 'people' | 'documents') => void
}
export const Work = createContext<Workspace | null>(null)
export const useWork = () => useContext(Work)!
export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : 'A local operation failed. Please retry.'

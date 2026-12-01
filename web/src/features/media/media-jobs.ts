// The media changes still on their way to the Repo (uploads and folder, rename, move and
// delete calls), shared by every media browser of the session so a pending row keeps its
// label across navigation and an upload started elsewhere (Overview, a field) shows in the
// folder it goes to. A job leaves once its change settles; the Repo's views then show the
// result.
import { useMemo, useSyncExternalStore } from 'react'

export type MediaJob =
  | { id: string; kind: 'upload'; directory: string; file: File }
  | { id: string; kind: 'folder'; directory: string; path: string }
  | { id: string; kind: 'rename' | 'move' | 'delete'; path: string }

type Scoped = MediaJob & { scope: string }

let jobs: readonly Scoped[] = []
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The jobs of one media root: `name` in the Repo `repoId` on `branch`. */
export function mediaScope(repoId: string, branch: string, name: string) {
  return JSON.stringify([repoId, branch, name])
}

export function startMediaJobs(scope: string, started: MediaJob[]) {
  jobs = [...jobs, ...started.map((job) => ({ ...job, scope }))]
  emit()
}

export function endMediaJobs(ids: readonly string[]) {
  const next = jobs.filter((job) => !ids.includes(job.id))
  if (next.length === jobs.length) return
  jobs = next
  emit()
}

/** Runs `change` as the pending `job` of `scope`. */
export async function trackMediaJob<T>(
  scope: string,
  job: MediaJob,
  change: () => Promise<T>,
): Promise<T> {
  startMediaJobs(scope, [job])
  try {
    return await change()
  } finally {
    endMediaJobs([job.id])
  }
}

export function useMediaJobs(scope: string): readonly MediaJob[] {
  const all = useSyncExternalStore(
    subscribe,
    () => jobs,
    () => jobs,
  )
  return useMemo(() => all.filter((job) => job.scope === scope), [all, scope])
}

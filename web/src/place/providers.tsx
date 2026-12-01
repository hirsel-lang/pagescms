// The two Places in React (docs/DESIGN.md §2.6 "Two Places in React"). `@hirsel/react` hooks
// read the nearest `PlaceProvider`, so the app sits under the Directory, each repository route
// under its Repo, and a Directory widget inside a repository page under `<InDirectory>`.
import { PlaceProvider } from '@hirsel/react'
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { RepoOpened } from './directory-api'
import { acquireRepo, RepoOpenError, type PagesPlace } from './places'

const DirectoryContext = createContext<PagesPlace | null>(null)
const RepoContext = createContext<Extract<
  RepoOpening,
  { status: 'open' }
> | null>(null)

export function DirectoryProvider({
  place,
  children,
}: {
  place: PagesPlace
  children?: ReactNode
}) {
  return (
    <DirectoryContext value={place}>
      <PlaceProvider place={place}>{children}</PlaceProvider>
    </DirectoryContext>
  )
}

/** Re-provides the Directory under a Repo, for the account menu and repository switcher. */
export function InDirectory({ children }: { children?: ReactNode }) {
  return <PlaceProvider place={useDirectoryPlace()}>{children}</PlaceProvider>
}

export function useDirectoryPlace(): PagesPlace {
  const place = useContext(DirectoryContext)
  if (!place)
    throw new Error('useDirectoryPlace needs a <DirectoryProvider> above it')
  return place
}

/** The Directory, or `null` when signed out (no `<DirectoryProvider>`). */
export function useOptionalDirectoryPlace(): PagesPlace | null {
  return useContext(DirectoryContext)
}

export function useRepoPlace(): PagesPlace {
  const repo = useContext(RepoContext)
  if (!repo) throw new Error('useRepoPlace needs a <RepoProvider> above it')
  return repo.place
}

/** What `directory.repos.open` answered for the current repository. */
export function useRepoOpened(): RepoOpened {
  const repo = useContext(RepoContext)
  if (!repo) throw new Error('useRepoOpened needs a <RepoProvider> above it')
  return repo.opened
}

export type RepoOpening =
  | { status: 'opening' }
  | { status: 'open'; place: PagesPlace; opened: RepoOpened }
  | { status: 'failed'; error: RepoOpenError | Error }

/** Opens (or shares) the Repo of `owner/repo` while the calling component is mounted. */
export function useRepoOpening(owner: string, repo: string): RepoOpening {
  const directory = useDirectoryPlace()
  const [state, setState] = useState<{ id: string; opening: RepoOpening }>({
    id: '',
    opening: { status: 'opening' },
  })
  const id = `${owner}/${repo}`
  useEffect(() => {
    const handle = acquireRepo(directory, owner, repo)
    let live = true
    handle.opening.then(
      ({ place, opened }) => {
        if (live) setState({ id, opening: { status: 'open', place, opened } })
      },
      (error: unknown) => {
        if (live)
          setState({
            id,
            opening: {
              status: 'failed',
              error: error instanceof Error ? error : new Error(String(error)),
            },
          })
      },
    )
    return () => {
      live = false
      handle.release()
    }
  }, [directory, owner, repo, id])
  return state.id === id ? state.opening : { status: 'opening' }
}

export function RepoProvider({
  owner,
  repo,
  pending,
  failed,
  children,
}: {
  owner: string
  repo: string
  pending?: ReactNode
  failed?: (error: RepoOpenError | Error) => ReactNode
  children?: ReactNode
}) {
  const opening = useRepoOpening(owner, repo)
  if (opening.status === 'opening') return pending ?? null
  if (opening.status === 'failed') {
    if (failed) return failed(opening.error)
    throw opening.error
  }
  return (
    <RepoContext value={opening}>
      <PlaceProvider place={opening.place}>{children}</PlaceProvider>
    </RepoContext>
  )
}

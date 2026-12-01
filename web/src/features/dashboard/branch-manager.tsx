import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import GitBranch from '@hugeicons/core-free-icons/GitBranchIcon'
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command'
import { useRepository } from '#/features/repository/repository-context'

export function BranchManager({
  open,
  onOpenChange,
  owner,
  repo,
  branch,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: string
  repo: string
  branch: string
}) {
  const { t: _t } = useUiMessages()

  const router = useRouter()
  const [search, setSearch] = useState('')
  // The shell view's branches, live: a branch created or deleted elsewhere shows here.
  const { branches } = useRepository()
  const filtered = branches.filter((value) =>
    value.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <CommandDialog
      title={_t({ message: 'All branches' })}
      description={_t({ message: 'Search and switch branches.' })}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setSearch('')
        }
      }}
    >
      <Command shouldFilter={false}>
        <CommandInput
          aria-label={_t({ message: 'Search branches' })}
          placeholder={_t({ message: 'Search branches…' })}
          value={search}
          onValueChange={setSearch}
        />
        <CommandList aria-label={_t({ message: 'Branches' })}>
          {filtered.length ? (
            <CommandGroup>
              {filtered.map((value) => (
                <CommandItem
                  key={value}
                  value={`branch:${value}`}
                  data-checked={value === branch}
                  onSelect={() => {
                    onOpenChange(false)
                    void router.navigate({
                      to: '/github/$owner/$repo/$branch',
                      params: { owner, repo, branch: value },
                    })
                  }}
                >
                  <HugeiconsIcon aria-hidden="true" icon={GitBranch} />
                  <span className="truncate">{value}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <UiTrans>No branches found.</UiTrans>
            </p>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

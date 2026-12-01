import { useLingui as useUiMessages } from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import CircleCheck from '@hugeicons/core-free-icons/CircleCheckIcon'
import Mail from '@hugeicons/core-free-icons/Mail01Icon'
import { Badge } from '#/components/ui/badge'
import type { Frozen, InviteState, Role } from '#/place'

/** Whether `role` allows fewer content or media operations than upstream's collaborator. */
export function roleIsLimited(role: Frozen<Role>) {
  return (
    !Object.values(role.entry).every(Boolean) ||
    !Object.values(role.media).every(Boolean)
  )
}

export function CollaboratorStatus({
  state,
  role,
}: {
  state: Frozen<InviteState>
  role?: Frozen<Role>
}) {
  const { t } = useUiMessages()
  const active = state.tag === 'Joined'
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge
        variant="secondary"
        className={!active ? 'text-muted-foreground' : undefined}
      >
        <HugeiconsIcon
          icon={active ? CircleCheck : Mail}
          aria-hidden="true"
          data-icon="inline-start"
        />
        {active
          ? t({ message: 'Active' })
          : t({ message: 'Invitation pending' })}
      </Badge>
      {role && roleIsLimited(role) ? (
        <Badge variant="outline" className="text-muted-foreground">
          {t({ message: 'Limited access' })}
        </Badge>
      ) : null}
    </div>
  )
}

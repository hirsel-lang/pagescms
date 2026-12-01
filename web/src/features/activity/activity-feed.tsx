import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { useState } from 'react'
import { Button } from '#/components/ui/button'
import { LoadError } from '#/components/operation-error'
import type { ConfigurationNavigationItem } from '#/shared/configuration-navigation'
import type { ActivityItem as FeedItem } from '#/lib/activity'
import { some, useRepoView, type ActivityItem } from '#/place'
import { useHeldView } from '#/features/repository/use-held-view'
import { ActivityFeedItem } from './activity-feed-item'
import { ActivityFeedSkeleton } from './activity-feed-skeleton'

const PAGE = 5

/** A feed row as the item component shows it; the key is unique across branches. */
export function feedItem(item: ActivityItem): FeedItem {
  const { row } = item
  return {
    id: `${item.branch}:${item.at_ms}:${item.id}`,
    kind: row.kind.tag.toLowerCase() as FeedItem['kind'],
    area: row.area.tag.toLowerCase() as FeedItem['area'],
    resource: row.subject,
    path: row.path,
    previousPath: some(row.previous_path) ?? null,
    actor: some(row.actor) ?? null,
    actorImage: some(row.actor_image) ?? null,
    title: some(row.title) ?? null,
    occurredAt: new Date(Number(item.at_ms)).toISOString(),
  }
}

export function ActivityFeed({
  account,
  coordinates,
  resources,
  hideWhenEmpty,
}: {
  account: string | undefined
  coordinates: { owner: string; repo: string; branch: string }
  resources: readonly ConfigurationNavigationItem[]
  hideWhenEmpty: boolean
}) {
  const { t: _t } = useUiMessages()

  const [count, setCount] = useState(PAGE)
  // One row past the shown ones says whether there is more.
  const view = useHeldView(
    useRepoView('activity', {
      branch: coordinates.branch,
      before: { tag: 'None' },
      size: BigInt(count + 1),
    }),
  )
  const events = (view.value ?? []).map(feedItem)
  const pending = !view.value && !view.refusal
  if (!account) return null
  if (hideWhenEmpty && !pending && !events.length && !view.refusal) return null
  const base = `/github/${[coordinates.owner, coordinates.repo, coordinates.branch].map(encodeURIComponent).join('/')}`
  return (
    <section aria-label={_t({ message: 'Activity' })} className="space-y-4">
      <h2 className="text-base font-medium">
        <UiTrans>Activity</UiTrans>
      </h2>
      <LoadError
        error={view.refusal}
        message={_t({ message: 'Activity could not be loaded.' })}
        stale={Boolean(view.value)}
      />
      {pending ? (
        <ActivityFeedSkeleton />
      ) : events.length ? (
        <ol aria-label={_t({ message: 'Activity' })}>
          {events.slice(0, count).map((item) => (
            <ActivityFeedItem
              key={item.id}
              item={item}
              base={base}
              resources={resources}
            />
          ))}
        </ol>
      ) : !view.refusal ? (
        <p className="text-sm text-muted-foreground">
          <UiTrans>No activity yet. Project changes will appear here.</UiTrans>
        </p>
      ) : null}
      {count < events.length ? (
        <div className="flex justify-start">
          <Button
            variant="secondary"
            size="sm"
            disabled={view.fetching}
            onClick={() => setCount((value) => value + PAGE)}
          >
            <UiTrans>Show more</UiTrans>
          </Button>
        </div>
      ) : null}
    </section>
  )
}

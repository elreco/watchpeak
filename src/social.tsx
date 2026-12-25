import { useEffect, useState } from 'react'
import { Check, ChevronDown, Copy, RefreshCw } from 'lucide-react'
import { scoreText } from '../shared/model.ts'
import type { Target } from '../shared/social.ts'
import { useLocale } from './Locale.tsx'
import type { useAccount } from './account.tsx'
import { Button, Loader } from './ui/components.tsx'
import { scale } from './ui/scale.ts'
import './social.css'

export type Session = ReturnType<typeof useAccount>
export type SocialProps = { account: Session; signIn: () => void }
export type Member = {
  handle: string
  bio: string
  tint: number
  listed: boolean
  sharing: 'all' | 'none' | 'reviews'
  mine: boolean
  votes: number
  average: number | null
  comments: number
  titles: number
  distribution: Record<number, number>
}
export type Message = Target & {
  id: string
  handle: string
  tint: number
  mine: boolean
  body: string
  spoiler: boolean
  hidden?: boolean
  deleted?: boolean
  created: string
  edited?: string
  depth: number
  parent?: string
  replies: number
  score?: number
  reaction?: string
  reactions: Record<string, number>
  reported?: boolean
}
export type Rating = Target & { score: number }
type Page<T> = { profile?: Member | null; handle?: string; tint?: number; items: T[]; total?: number }
type Resource<T> = { data?: Page<T>; token: string; more: boolean; error: boolean; busy: boolean }
function rowKey(row: Member | Rating | Message) {
  if ('id' in row) return row.id
  if ('title' in row) return [row.title, row.season, row.episode].join(':')
  return row.handle
}
export function useSocial<T extends Member | Rating | Message>(
  account: Session,
  op: string,
  args: object,
  enabled = true,
) {
  const limit = op === 'members' || op === 'profile' ? 12 : 8
  const [state, set] = useState<Resource<T>>()
  const [req, request] = useState({ token: '', skip: 0, n: 0 })
  const { db, user, authPending } = account
  const query = JSON.stringify(args)
  const token = [user?.id, op, query].join('|')
  const current = state?.token === token ? state : undefined
  const skip = req.token === token ? req.skip : 0
  useEffect(() => {
    if (!db || authPending || !enabled) return
    const cancel = new AbortController()
    set((old) => ({
      token,
      busy: true,
      more: false,
      error: false,
      ...(old?.token === token ? { data: old.data, more: old.more } : {}),
    }))
    const timer = setTimeout(
      async () => {
        const { data, error } = await db
          .rpc('wp_community_page', { op, args: { ...JSON.parse(query), skip } })
          .abortSignal(AbortSignal.any([cancel.signal, AbortSignal.timeout(12000)]))
        if (cancel.signal.aborted) return
        if (error || !data) {
          set((prev) => ({ token, more: false, ...prev, error: true, busy: false }))
          return
        }
        set((old) => {
          const previous = skip ? (old?.data?.items ?? []) : []
          const seen = new Set(previous.map(rowKey))
          const page: T[] = data.items.slice(0, limit)
          const items = [...previous, ...page.filter((row) => !seen.has(rowKey(row)))]
          return {
            token,
            busy: false,
            error: false,
            data: { ...data, items },
            more: data.items.length > limit,
          }
        })
      },
      op === 'members' && JSON.parse(query).q ? 245 : 0,
    )
    return () => {
      clearTimeout(timer)
      cancel.abort()
    }
  }, [db, authPending, token, query, op, limit, req.n, enabled])
  const reload = (n = 0) => request((r) => ({ token, skip: n, n: r.n + 1 }))
  return {
    data: current?.data,
    pending: !current || current.busy,
    error: !!current?.error,
    more: !!current?.more,
    retry: () => reload(current?.error ? skip : 0),
    moreRows: () => reload(current?.data?.items.length),
    update: (f: (page: Page<T>) => Page<T>) =>
      set((old) => (old?.token === token && old.data ? { ...old, data: f(old.data) } : old)),
  }
}
export async function change<T>(account: Session, op: string, args: object) {
  if (!account.db || !account.user) throw Error('login')
  const { data, error } = await account.db
    .rpc('wp_community_change', { op, args })
    .abortSignal(AbortSignal.timeout(15000))
  if (error)
    throw Error(error.code === '23505' ? 'taken' : error.message === 'rate limit' ? 'limit' : 'failed')
  return data as T
}

export function PageEnd({
  state,
}: {
  state: Pick<ReturnType<typeof useSocial>, 'pending' | 'error' | 'more' | 'retry' | 'moreRows'>
}) {
  const { tr } = useLocale()
  if (!state.pending && !state.more && !state.error) return null
  return (
    <div className="socialEnd">
      {state.pending ? (
        <Loader label={tr('Chargement…')} />
      ) : state.error ? (
        <>
          <small role="alert">{tr('Chargement impossible')}</small>
          <Button onClick={state.retry} size="sm">
            <RefreshCw />
            {tr('Réessayer')}
          </Button>
        </>
      ) : (
        <Button onClick={state.moreRows} variant="ghost" size="sm">
          {tr('Voir plus')}
          <ChevronDown />
        </Button>
      )}
    </div>
  )
}
export function Avatar({ person }: { person: Pick<Member, 'handle' | 'tint'> }) {
  return (
    <span className="socialAvatar" data-tone={person.tint} aria-hidden="true">
      {person.handle.slice(0, 1).toUpperCase()}
    </span>
  )
}
export function Mark({ value }: { value: number }) {
  const { fill, ink } = scale(value)
  return (
    <span className="ratingTile socialScore" style={{ backgroundColor: fill, color: ink }}>
      {scoreText(value)}
      <span className="sr-only"> / 10</span>
    </span>
  )
}
export function CopyLink({ url, compact = false }: { url: string; compact?: boolean }) {
  const { tr } = useLocale()
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (done) {
      const timer = setTimeout(() => setDone(false), 1900)
      return () => clearTimeout(timer)
    }
  }, [done])
  const label = tr(done ? 'Lien copié' : 'Copier le lien')
  return (
    <>
      <button
        type="button"
        className={compact ? 'socialAction' : 'button'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(new URL(url, location.origin).href)
            setDone(true)
            setFailed(false)
          } catch {
            setFailed(true)
          }
        }}
        title={label}
        aria-label={label}
      >
        {done ? <Check /> : <Copy />}
        {!compact && label}
      </button>
      {failed && <a href={url}>{tr('Ouvrir le lien')}</a>}
    </>
  )
}
export function When({ at }: { at: string }) {
  const { tag } = useLocale()
  const time = new Date(at)
  const minutes = (Date.now() - time.getTime()) / 60000
  const fmt = new Intl.RelativeTimeFormat(tag, { numeric: 'auto', style: 'short' })
  return (
    <time dateTime={at} title={time.toLocaleString(tag)}>
      {minutes < 1
        ? fmt.format(0, 'second')
        : minutes < 60
          ? fmt.format(-Math.max(0, Math.floor(minutes)), 'minute')
          : minutes < 1440
            ? fmt.format(-Math.floor(minutes / 60), 'hour')
            : time.toLocaleDateString(tag, {
                day: 'numeric',
                month: 'short',
                year: time.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
              })}
    </time>
  )
}

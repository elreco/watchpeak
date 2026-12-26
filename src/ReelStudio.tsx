import { useState, useEffect, useRef, useCallback } from 'react'
import {
  ArrowUpRight,
  CalendarClock,
  ChartNoAxesColumn,
  CalendarDays,
  Check,
  Clapperboard,
  Copy,
  Edit3,
  Eye,
  Heart,
  MessageCircle,
  Pause,
  Plus,
  RefreshCw,
  Save,
  Send,
  Bookmark,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import type { useAccount } from './account.tsx'
import { useLocale } from './Locale.tsx'
import { useClock } from './useClock.ts'
import { validId } from '../shared/model.ts'
import { languages } from '../shared/locale.ts'
import {
  newReel,
  nextRuns,
  metrics,
  type Dashboard,
  type Schedule,
  type ReelConfig,
  type Publication,
} from '../shared/reels.ts'
import { Button, IconButton, Modal } from './ui/components.tsx'
import { Source } from './ui/Source.tsx'
import { Appearance, Content, Planning, ReelPreview, Slots, useReel, musicLabel } from './ReelEditor.tsx'
import './reel.css'
import './reelStudio.css'

type Props = { account: ReturnType<typeof useAccount>; signIn: () => void }
const statuses = {
  draft: 'Brouillon',
  active: 'Actif',
  paused: 'En pause',
  done: 'Terminé',
  failed: 'Échec',
  preparing: 'Préparation',
  publishing: 'Envoi en cours',
  published: 'Publié',
  skipped: 'Ignoré',
  uncertain: 'À vérifier sur Instagram',
}
const problems: Record<string, string> = {
  access: 'Vérifie ton abonnement et ton compte Instagram.',
  expired: 'Reconnecte ton compte Instagram.',
  cancelled: 'Envoi annulé.',
  late: 'Créneau dépassé.',
  empty: 'Titre, note ou variable indisponible.',
  uncertain: 'Envoi incertain. Vérifie Instagram avant de reprendre.',
  render: 'Échec de la création de la vidéo.',
  audio: 'Musique indisponible. Reel non envoyé.',
}
const measures = {
  views: ['Vues', Eye],
  reach: ['Couverture', Users],
  likes: ['Mentions J’aime', Heart],
  comments: ['Commentaires', MessageCircle],
  saved: ['Enregistrements', Bookmark],
  shares: ['Partages', Send],
} as const
const tabNames = [
  ['edit', 'Créer', Clapperboard],
  ['jobs', 'Programmations', CalendarClock],
  ['reports', 'Performances', ChartNoAxesColumn],
] as const
const restoreKey = 'wp.reel.resume'
const igResult = new URLSearchParams(location.search).get('ig')
function Instagram() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="21"
      height="21"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.3" />
      <circle cx="17.5" cy="6.8" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  )
}
function initial(locale: ReelConfig['locale'], owner?: string): { config: ReelConfig; edit?: Schedule } {
  const defaults = newReel(locale, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  defaults.music = 'genre'
  const titleId = new URLSearchParams(location.search).get('title')
  try {
    const draft = JSON.parse(sessionStorage.getItem(restoreKey) || 'null')
    if (
      draft &&
      draft.until > Date.now() &&
      (!titleId || draft.config?.titleId === titleId) &&
      (!draft.owner || draft.owner === owner)
    )
      return { config: draft.config, edit: draft.owner === owner ? draft.edit : undefined }
    if (titleId && validId.test(titleId)) {
      const data = JSON.parse(sessionStorage.getItem('wp.reel.import') || 'null')
      return { config: { ...defaults, ...(data?.titleId === titleId ? data : {}), titleId } }
    }
  } catch {}
  return { config: defaults }
}
function stamp(t: string | number, tag: string, zone?: string) {
  return new Date(t).toLocaleString(tag, {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function Agenda({ items, now, config }: { items: Schedule[]; now: number; config?: ReelConfig }) {
  const { tr, tag } = useLocale()
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const events = (
    config
      ? nextRuns(config, now, 9).map((at) => ({ at, name: config.name, id: 'draft' }))
      : items.flatMap((j) =>
          nextRuns(j.config, j.next_at ? Date.parse(j.next_at) - 1 : now, 9).map((at) => ({
            at,
            name: j.config.name,
            id: j.id,
          })),
        )
  )
    .sort((a, b) => a.at - b.at)
    .slice(0, 9)
  const date = new Intl.DateTimeFormat(tag, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: zone,
  })
  const hour = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone })
  return (
    <section className="rsPanel">
      <h2>
        <CalendarDays />
        {tr(config || !items[0]?.next_at ? 'Simulation' : 'Prochains créneaux')}
      </h2>
      <small>{zone}</small>
      {events.length ? (
        <ol className="rsTimeline">
          {events.map(({ at, name, id }, index) => (
            <li key={id + at}>
              <time dateTime={new Date(at).toISOString()}>
                {date.format(at) !== date.format(events[index - 1]?.at || 0) && (
                  <span>{date.format(at)}</span>
                )}
                <b>{hour.format(at)}</b>
              </time>
              <span>{name}</span>
            </li>
          ))}
        </ol>
      ) : (
        <small>{tr('Choisis au moins un créneau à venir.')}</small>
      )}
    </section>
  )
}
function Performance({
  items,
  busy,
  insights,
  refresh,
}: {
  items: Publication[]
  busy: boolean
  insights: boolean
  refresh: (id: string) => void
}) {
  const { tr, tag } = useLocale()
  const published = items.filter((e) => e.status === 'published')
  const [filter, set] = useState('')
  const list = filter ? items.filter((e) => e.schedule_id === filter) : items
  const results = filter ? published.filter((e) => e.schedule_id === filter) : published
  const num = (v?: number) => (v == null ? '—' : v.toLocaleString(tag))
  const max = Math.max(1, ...results.map((e) => e.metrics.views || 0))
  return (
    <div className="rsStack">
      {items.length > 0 && (
        <div className="rsChips">
          <button aria-pressed={!filter} onClick={() => set('')}>
            {tr('Tout')}
          </button>
          {[...new Map(items.map((e) => [e.schedule_id, e.name]))].map(([id, name]) => (
            <button key={id} aria-pressed={id === filter} onClick={() => set(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="rsMetrics">
        {metrics.map((k) => {
          const [label, Icon] = measures[k]
          const values = results.flatMap((e) => e.metrics[k] ?? [])
          return (
            <div key={k}>
              <span>
                <Icon />
                {tr(label)}
              </span>
              <strong>{num(values.length ? values.reduce((a, b) => a + b, 0) : undefined)}</strong>
            </div>
          )
        })}
      </div>
      <section className="rsPanel">
        <h2>
          <ChartNoAxesColumn />
          {tr('Historique')}
        </h2>
        <small>
          {tr(
            'Somme des données disponibles sur les 60 derniers envois. La couverture est additionnée par Reel.',
          )}
        </small>
        {!list.length && <p>{tr('Les résultats apparaîtront ici après ta première publication.')}</p>}
        {list.map((e) => (
          <article key={e.id} className="rsRow">
            <div className="rsLine">
              <strong>{e.title || e.name}</strong>
              <span className="rsBadge" data-state={e.status}>
                {tr(statuses[e.status])}
              </span>
            </div>
            <small>
              {e.name} · @{e.username} · {stamp(e.scheduled_at, tag)}
            </small>
            {e.reason && <p>{tr(problems[e.reason] || 'Instagram a refusé la demande.')}</p>}
            {e.status === 'published' && (
              <>
                {e.metrics.views != null && (
                  <div className="rsBar">
                    <i style={{ width: (100 * e.metrics.views) / max + '%' }} />
                  </div>
                )}
                <div className="rsNumbers">
                  {metrics.map((k) => (
                    <span key={k}>
                      {tr(measures[k][0])} <b>{num(e.metrics[k])}</b>
                    </span>
                  ))}
                </div>
                <div className="rsLine">
                  {e.measured_at && (
                    <small>
                      {tr('Actualisé')} · {stamp(e.measured_at, tag)}
                    </small>
                  )}
                  {e.permalink && (
                    <a href={e.permalink} target="_blank" rel="noopener noreferrer">
                      Instagram <ArrowUpRight />
                    </a>
                  )}
                  {insights && (
                    <Button size="sm" disabled={busy} onClick={() => refresh(e.id)}>
                      <RefreshCw />
                      {tr('Actualiser')}
                    </Button>
                  )}
                </div>
              </>
            )}
          </article>
        ))}
      </section>
    </div>
  )
}

type Action =
  | { type: 'review-post'; target: string; titleId: string; caption: string; config: ReelConfig }
  | { type: 'delete'; job: Schedule }
  | { type: 'disconnect' }
  | { type: 'activate'; target: string; config: ReelConfig; edit?: Schedule }
export default function ReelStudio({ account, signIn }: Props) {
  const { tr, locale, tag, local } = useLocale()
  const owner = account.user?.id
  const [start] = useState(() => initial(locale, owner))
  const [c, set] = useState<ReelConfig>(start.config)
  const [tab, go] = useState<string>('edit')
  const [edit, editing] = useState<Schedule | undefined>(start.edit)
  const [dashboard, show] = useState<Dashboard>()
  const [problem, fail] = useState('')
  const [confirm, ask] = useState<Action>()
  const [busy, working] = useState(false)
  const [reload, recheck] = useState(0)
  const [feedback, notify] = useState(
    igResult === 'connected'
      ? 'Instagram connecté.'
      : igResult === 'mismatch'
        ? 'Déconnecte le compte précédent avant de changer de compte.'
        : igResult
          ? 'Connexion Instagram impossible.'
          : '',
  )
  const gate = useRef(false)
  const section = useRef<HTMLDivElement>(null)
  const time = useClock() || Date.now()
  const patch = (data: Partial<ReelConfig>) => set((prev) => ({ ...prev, ...data }))
  const validTimes = c.times.every((t) => t.length === 5) && new Set(c.times).size === c.times.length
  const runs = validTimes ? nextRuns(c, time, 3) : []
  const first = runs[0]
  const data = useReel(c, edit?.last_title, dashboard?.reviewUntil ? undefined : first)
  const profile = dashboard?.account
  const enabled = dashboard?.enabled
  const ready = profile && enabled && Date.parse(profile.expires_at) > time
  const jobs = dashboard?.jobs || []
  const paid = dashboard?.paid
  const reviewing = !!dashboard?.reviewUntil && dashboard.reviewUntil > time
  const canEdit = paid || reviewing
  const pendingPost = dashboard?.history.some((e) => ['preparing', 'publishing'].includes(e.status))
  useEffect(() => {
    if (tab !== 'reports' || !pendingPost || !reviewing) return
    const timer = setTimeout(() => recheck((r) => r + 1), 8000)
    return () => clearTimeout(timer)
  }, [tab, pendingPost, reviewing, dashboard])
  const name = (
    c.mode === 'trending' ? tr('Tendances du moment') : data.content?.model.title || c.titleId
  ).slice(0, 90)
  const config = { ...c, name: c.name.trim() || name }
  const drafts = jobs.filter((j) => j.status === 'draft')
  const upNext = jobs
    .filter((j) => j.next_at)
    .sort((a, b) => Date.parse(a.next_at!) - Date.parse(b.next_at!))
  const scheduleOk =
    !!c.start && validTimes && (!c.repeat || (!!c.days.length && (!c.end || c.end >= c.start)))
  const rpc = useCallback(
    async <T,>(route: string, body?: object, signal?: AbortSignal): Promise<T> => {
      const session = owner ? (await account.db?.auth.getSession())?.data.session : null
      if (owner && session?.user.id !== owner) throw Error('401')
      const response = await fetch('/api/reels' + route, {
        method: body ? 'POST' : 'GET',
        signal: signal || AbortSignal.timeout(25000),
        cache: 'no-store',
        headers: {
          ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!response.ok) throw Error(String(response.status))
      return response.json()
    },
    [account.db, owner],
  )
  useEffect(() => {
    if (account.authPending) return
    const controller = new AbortController()
    if (owner)
      try {
        sessionStorage.removeItem(restoreKey)
      } catch {}
    void rpc<Dashboard>(owner ? '' : '/status', undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) show(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('Studio indisponible. Réessaie dans un instant.')
      })
    return () => controller.abort()
  }, [rpc, reload, owner, account.authPending])
  function refresh() {
    fail('')
    recheck((r) => r + 1)
  }
  function switchTo(value: string) {
    go(value)
    section.current?.scrollIntoView({ block: 'start' })
  }
  function open(job?: Schedule, clone = false) {
    set(
      job
        ? { ...job.config, name: clone ? (job.config.name + ' (2)').slice(0, 90) : job.config.name }
        : { ...newReel(locale, c.zone), music: 'genre' },
    )
    editing(clone ? undefined : job)
    notify('')
    switchTo('edit')
  }
  function keep() {
    try {
      sessionStorage.setItem(
        restoreKey,
        JSON.stringify({ config: c, owner, edit, until: Date.now() + 30 * 60000 }),
      )
    } catch {}
  }
  async function action(route: string, body: object) {
    if (gate.current) return
    gate.current = true
    working(true)
    fail('')
    notify('')
    try {
      const result = await rpc<{ url?: string }>('/' + route, body)
      if (route === 'review-post') {
        switchTo('reports')
        refresh()
        return
      }
      if (route === 'login' && result.url) {
        keep()
        location.assign(result.url)
        return
      }
      if (route === 'save') {
        editing(undefined)
        set({ ...newReel(locale, c.zone), music: 'genre' })
        switchTo('jobs')
      }
      if (
        route === 'disconnect' ||
        ((route === 'delete' || route === 'pause') && 'id' in body && body.id === edit?.id)
      )
        editing(undefined)
      notify(route === 'save' ? 'Programmation enregistrée.' : 'Modifications enregistrées.')
      refresh()
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      fail(
        code === '409'
          ? 'Cette programmation ou ce compte a changé. Actualise avant de continuer.'
          : code === '400'
            ? 'Vérifie les champs et les horaires.'
            : 'Studio indisponible. Réessaie dans un instant.',
      )
      section.current?.scrollIntoView({ block: 'start' })
    } finally {
      ask(undefined)
      gate.current = false
      working(false)
    }
  }
  const revision = (j?: Schedule) => (j ? { id: j.id, revision: j.revision } : undefined)
  function commit(a: Action) {
    if (a.type === 'review-post')
      return action('review-post', {
        target: a.target,
        titleId: a.titleId,
        caption: a.caption,
        config: a.config,
        confirm: true,
      })
    if (a.type === 'activate')
      return action('save', {
        activate: true,
        config: a.config,
        target: a.target,
        edit: revision(a.edit),
      })
    return action(a.type, a.type === 'delete' ? revision(a.job)! : {})
  }
  const link = () => action('login', { locale })
  const plus = !owner ? (
    <Button
      variant="primary"
      disabled={busy || account.authPending}
      onClick={() => {
        keep()
        signIn()
      }}
    >
      {tr('Se connecter')}
    </Button>
  ) : !paid ? (
    <a className="button" data-variant="primary" onClick={keep} href={local('/pricing?plan=plus')}>
      {tr('Découvrir Plus')}
    </a>
  ) : null
  return (
    <main className="wrap page reelStudio">
      <div className="rsHead">
        <div>
          <a href="https://www.instagram.com/watchpeakapp/" target="_blank" rel="noopener noreferrer">
            <Instagram /> Instagram Reels <span>· @watchpeakapp</span>
            <ArrowUpRight />
          </a>
          <h1>{tr('Studio de partage')}</h1>
        </div>
        <div className="rsAccount">
          {profile && (
            <>
              <strong>@{profile.username}</strong>
              <IconButton
                label={tr('Déconnecter Instagram')}
                onClick={() => ask({ type: 'disconnect' })}
              >
                <X />
              </IconButton>
            </>
          )}
          {enabled && canEdit && (!ready || !profile?.insights) && (
            <Button disabled={busy} onClick={link}>
              <Instagram />
              {tr(profile ? 'Reconnecter Instagram' : 'Connecter Instagram')}
            </Button>
          )}
          {!profile && dashboard && (
            <small>
              {tr(
                enabled
                  ? 'Compte Instagram professionnel requis'
                  : 'Connexion Instagram en attente de configuration',
              )}
            </small>
          )}
        </div>
      </div>
      <div ref={section} className="rsWorkspace">
        {reviewing && (
          <div className="rsNotice" role="status">
            {tr('Accès de test jusqu’au')} {stamp(dashboard.reviewUntil!, tag)} ·{' '}
            {tr(
              jobs.some((j) => j.status === 'active')
                ? 'Programmation de test active. Tu peux la suspendre dans le calendrier.'
                : dashboard.testPost
                  ? 'Un seul Reel de test. Aucune programmation automatique.'
                  : 'Brouillons et connexion Instagram. Publication désactivée.',
            )}
          </div>
        )}
        <div className="rsTabs" role="group" aria-label={tr('Studio de partage')}>
          {tabNames.map(([id, text, Icon]) => (
            <button type="button" key={id} aria-pressed={tab === id} onClick={() => go(id)}>
              <Icon />
              {tr(text)}
              {id === 'jobs' && !!jobs.length && <b>{jobs.length}</b>}
            </button>
          ))}
          {owner && (
            <IconButton label={tr('Actualiser')} disabled={busy} variant="ghost" onClick={refresh}>
              <RefreshCw />
            </IconButton>
          )}
        </div>
        {problem ? (
          <div className="rsLine rsNotice" role="alert">
            {tr(problem)}
            <Button onClick={refresh} size="sm">
              {tr('Réessayer')}
            </Button>
          </div>
        ) : (
          feedback &&
          (feedback !== 'Instagram connecté.' || !!profile) && (
            <p role="status" className="rsNotice">
              {(!igResult || profile) && <Check />}
              {tr(feedback)}
            </p>
          )
        )}
        {tab === 'edit' ? (
          <div className="rsGrid">
            <div className="rsStack">
              {edit && (
                <div className="rsLine rsNotice">
                  {edit.config.name}
                  <Button variant="ghost" size="sm" onClick={() => open()}>
                    <X />
                    {tr('Annuler')}
                  </Button>
                </div>
              )}
              <Content c={c} patch={patch} data={data} />
              <Appearance c={c} patch={patch} track={data.content?.settings.track} />
              <a className="rsJump" href="#studio-preview">
                <Eye />
                {tr('Aperçu')}
              </a>
              <Planning c={c} patch={patch} runs={runs} placeholder={name} />
              <section className="rsPanel">
                {canEdit ? (
                  <>
                    {!ready && !reviewing && (
                      <small>
                        {tr(
                          enabled
                            ? 'Connecte Instagram pour activer les envois.'
                            : 'Tu peux enregistrer des brouillons. La publication automatique attend la configuration Instagram.',
                        )}
                      </small>
                    )}
                    <div className="rsActions">
                      <Button
                        disabled={busy || !scheduleOk}
                        onClick={() => action('save', { activate: false, config, edit: revision(edit) })}
                      >
                        <Save />
                        {tr(
                          edit?.status === 'active'
                            ? 'Repasser en brouillon'
                            : 'Enregistrer le brouillon',
                        )}
                      </Button>
                      {reviewing && ready && dashboard.testPost && (
                        <Button
                          variant="primary"
                          disabled={busy || !data.content?.valid || data.loading}
                          onClick={() => {
                            if (data.content?.valid)
                              ask({
                                type: 'review-post',
                                target: profile.instagram_id,
                                config,
                                titleId: data.id,
                                caption: data.content.caption,
                              })
                          }}
                        >
                          <Send />
                          {tr('Publier un Reel de test')}
                        </Button>
                      )}
                      {ready && paid ? (
                        <Button
                          variant="primary"
                          disabled={busy || !data.content?.valid || !first || !scheduleOk}
                          onClick={() =>
                            ask({ type: 'activate', target: profile.instagram_id, config, edit })
                          }
                        >
                          <CalendarClock />
                          {tr('Programmer')}
                        </Button>
                      ) : (
                        !ready &&
                        enabled && (
                          <Button variant="primary" disabled={busy} onClick={link}>
                            <Instagram />
                            {tr('Connecter Instagram')}
                          </Button>
                        )
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rsLine">
                    <div>
                      <strong>Watch Peak Plus</strong>
                      <small>
                        {tr(
                          'Les abonnés peuvent enregistrer des brouillons et préparer leur calendrier.',
                        )}
                      </small>
                    </div>
                    {plus}
                  </div>
                )}
              </section>
            </div>
            <ReelPreview data={data} c={c} patch={patch} />
          </div>
        ) : tab === 'jobs' ? (
          <div className="rsGrid">
            <section className="rsPanel">
              <div className="rsLine">
                <h2>
                  <CalendarClock />
                  {tr('Programmations')}
                </h2>
                <Button size="sm" onClick={() => open()}>
                  <Plus />
                  {tr('Créer')}
                </Button>
              </div>
              {!jobs.length && (
                <>
                  <p>{tr('Aucune programmation enregistrée.')}</p>
                  {!canEdit && (
                    <small>
                      {tr('Les abonnés peuvent enregistrer des brouillons et préparer leur calendrier.')}
                    </small>
                  )}
                  {plus}
                </>
              )}
              {jobs.map((j) => (
                <article key={j.id} className="rsRow">
                  <div className="rsLine">
                    <strong>{j.config.name}</strong>
                    <span data-state={j.status} className="rsBadge">
                      {tr(statuses[j.status])}
                    </span>
                  </div>
                  <div className="rsNumbers">
                    <span>{tr(j.config.mode === 'trending' ? 'Tendances' : 'Un titre')}</span>
                    <span>
                      {j.config.repeat
                        ? [...j.config.days]
                            .sort()
                            .map((day) =>
                              new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' }).format(
                                Date.UTC(2024, 0, day),
                              ),
                            )
                            .join(' ')
                        : j.config.start}
                    </span>
                    {j.config.source && <Source name={j.config.source} />}
                    <span>
                      {languages[j.config.locale].name} · {musicLabel(j.config.music ?? 'none', tr)}
                    </span>
                    <span>
                      {j.config.times.join(' · ')} · {j.config.zone}
                    </span>
                  </div>
                  <div className="rsActions">
                    <Button size="sm" onClick={() => open(j)} disabled={busy}>
                      <Edit3 />
                      {tr(
                        j.status === 'paused' && ready && paid
                          ? 'Reprendre'
                          : j.status === 'active'
                            ? 'Modifier'
                            : 'Ouvrir',
                      )}
                    </Button>
                    {j.status === 'active' && (
                      <Button size="sm" disabled={busy} onClick={() => action('pause', revision(j)!)}>
                        <Pause />
                        {tr('Pause')}
                      </Button>
                    )}
                    <IconButton size="sm" label={tr('Dupliquer')} onClick={() => open(j, true)}>
                      <Copy />
                    </IconButton>
                    <IconButton
                      size="sm"
                      label={tr('Supprimer')}
                      disabled={busy}
                      onClick={() => ask({ type: 'delete', job: j })}
                    >
                      <Trash2 />
                    </IconButton>
                  </div>
                </article>
              ))}
            </section>
            <div className="rsStack">
              <Agenda
                items={upNext.length ? upNext : drafts}
                now={time}
                config={upNext.length || drafts.length ? undefined : config}
              />
              {!upNext.length && !drafts.length && (
                <Button onClick={() => switchTo('edit')}>{tr('Modifier')}</Button>
              )}
            </div>
          </div>
        ) : (
          <Performance
            items={dashboard?.history || []}
            busy={busy}
            insights={!!(ready && canEdit && profile.insights)}
            refresh={(id) => action('insights', { id })}
          />
        )}
      </div>
      {confirm && (
        <Modal label={tr('Confirmer')} close={() => !busy && ask(undefined)} focusInput={false}>
          <div className="rsStack">
            <h2>
              {tr(
                confirm.type === 'delete'
                  ? 'Supprimer la programmation ?'
                  : confirm.type === 'disconnect'
                    ? 'Déconnecter Instagram ?'
                    : confirm.type === 'review-post'
                      ? 'Publier ce Reel maintenant ?'
                      : 'Activer la programmation ?',
              )}
            </h2>
            {confirm.type === 'review-post' ? (
              <>
                <strong>
                  @{profile?.username} · {confirm.config.duration} s ·{' '}
                  {confirm.config.locale.toUpperCase()}
                </strong>
                <p className="rsCaption">{confirm.caption}</p>
                <p>
                  {tr(
                    confirm.config.music && confirm.config.music !== 'none'
                      ? 'Ce Reel sera publié sur Instagram avec la musique indiquée. Le calendrier restera inchangé.'
                      : 'Ce Reel sera publié sur Instagram sans musique. Le calendrier restera inchangé.',
                  )}
                </p>
                {confirm.config.feed && <small>{tr('Afficher aussi dans le fil Instagram')}</small>}
              </>
            ) : confirm.type === 'activate' ? (
              <>
                <strong>
                  @{profile?.username} · {confirm.config.name}
                </strong>
                <p>
                  {tr('Watch Peak publiera automatiquement à ces horaires, même si tu fermes le site.')}
                </p>
                <small>
                  {tr(c.repeat ? 'Chaque semaine' : 'Une fois')} ·{' '}
                  {c.repeat &&
                    [...c.days]
                      .sort()
                      .map((day) =>
                        new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' }).format(
                          Date.UTC(2024, 0, day),
                        ),
                      )
                      .join(' ')}{' '}
                  {c.times.join(' / ')} · {c.feed ? tr('Afficher aussi dans le fil Instagram') : 'Reels'}{' '}
                  {c.end && ' · ' + c.end}
                </small>
                <Slots zone={c.zone} runs={runs} music={c.music} />
                <small>
                  {tr('Langue de la vidéo')} · {languages[c.locale].name}
                </small>
                <small>
                  {tr('Musique')} · {musicLabel(c.music ?? 'none', tr)}
                </small>
                <p className="rsCaption">{data.content?.caption}</p>
              </>
            ) : (
              <p>
                {confirm.type === 'delete'
                  ? confirm.job.config.name
                  : tr('Toutes les programmations actives seront mises en pause.')}
              </p>
            )}
            <div className="rsActions">
              <Button disabled={busy} onClick={() => ask(undefined)}>
                {tr('Annuler')}
              </Button>
              <Button
                disabled={
                  busy || (confirm.type === 'activate' && (!first || !ready || !data.content?.valid))
                }
                variant={
                  confirm.type === 'activate' || confirm.type === 'review-post' ? 'primary' : 'danger'
                }
                onClick={() => commit(confirm)}
              >
                {tr(
                  confirm.type === 'activate'
                    ? 'Confirmer la programmation'
                    : confirm.type === 'review-post'
                      ? 'Publier maintenant'
                      : 'Confirmer',
                )}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  )
}

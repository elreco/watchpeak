import { useState, useMemo, useCallback, useRef, useEffect, type ReactNode } from 'react'
import {
  ArrowLeftRight,
  CalendarClock,
  CalendarDays,
  Check,
  Clock3,
  Clapperboard,
  Download,
  Film,
  Layers,
  Palette,
  Play,
  Square,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  X,
} from 'lucide-react'
import { languages, locales, type Locale } from '../shared/locale.ts'
import { allSources } from '../shared/analytics.ts'
import { mergeCommunity, type Community } from '../shared/model.ts'
import type { Trending } from '../shared/pages.ts'
import {
  localDay,
  pickTrend,
  reelContent,
  reelParams,
  variables,
  type ReelConfig,
} from '../shared/reels.ts'
import { palettes, shareSelection } from '../shared/shareData.ts'
import { picks } from '../shared/picks.ts'
import { useLocale } from './Locale.tsx'
import { Finder } from './Catalog.tsx'
import { Button, Choice, Field, IconButton, Loader, Modal, Segmented } from './ui/components.tsx'
import { Source } from './ui/Source.tsx'
import { useTitle, useResource } from './useResource.ts'
import { useShareArt } from './useShareArt.ts'
import { SharePreview } from './SharePreview.tsx'
import type { Reel, VideoArt } from './reel.ts'
import {
  filters,
  matchesMood,
  recordings,
  tracks,
  trackFor,
  type Mood,
  type Music,
  type Track,
} from '../shared/reelMusic.ts'
import { reelAudio } from './reelAudio.ts'

type Form = { c: ReelConfig; patch: (value: Partial<ReelConfig>) => void }
const nothing = () => {}
export function useReel(c: ReelConfig, last?: string | null, slot?: number) {
  const live = c.mode === 'trending'
  const feed = useResource<Trending>(live ? '/ui/trending' : '')
  const trend = live ? pickTrend(c, feed.data, last) : undefined
  const id = live ? trend?.card.id || '' : c.titleId
  const detail = useTitle(id)
  const votes = useResource<Community[]>(id ? '/ui/votes/' + id : '')
  const title = useMemo(
    () => (detail.data && votes.data ? mergeCommunity(detail.data, votes.data) : detail.data),
    [detail.data, votes.data],
  )
  const content = useMemo(
    () => title && reelContent(c, title, location.origin, trend?.rank, slot),
    [c, title, trend?.rank, slot],
  )
  const { art } = useShareArt(id)
  const loading = feed.loading || detail.loading
  return {
    content,
    title,
    art,
    loading,
    trend,
    id,
    refresh: () => {
      if (live) feed.retry()
      detail.retry()
      votes.retry()
    },
  }
}
type Preview = ReturnType<typeof useReel>

function Video({
  model,
  art,
  patch,
  canPage,
}: {
  model: Reel
  art?: VideoArt
  canPage: boolean
  patch: Form['patch']
}) {
  const { tr } = useLocale()
  const [expanded, expand] = useState(false)
  const [progress, report] = useState<number>()
  const [error, warn] = useState(false)
  const job = useRef<AbortController | null>(null)
  const fail = useCallback(() => warn(true), [])
  const signature = JSON.stringify(model)
  const stable = useMemo(() => JSON.parse(signature) as Reel, [signature])
  useEffect(() => {
    warn(false)
    return () => job.current?.abort()
  }, [signature])
  async function download() {
    if (!art || job.current) return
    const task = new AbortController()
    job.current = task
    report(0)
    warn(false)
    try {
      const { exportVideo } = await import('./exportVideo.ts')
      const file = await exportVideo(model, art, 'watchpeak-reel', task.signal, report)
      task.signal.throwIfAborted()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    } catch {
      if (!task.signal.aborted) warn(true)
    } finally {
      report(undefined)
      job.current = null
    }
  }
  const preview = (
    <SharePreview
      model={stable}
      art={art}
      format="video"
      expanded={expanded}
      busy={progress != null}
      expand={() => expand(!expanded)}
      save={nothing}
      signature={signature}
      fail={fail}
      filename="watchpeak-reel"
      changePage={(i) => patch({ page: i })}
      canPage={canPage}
    />
  )
  return (
    <>
      {expanded ? (
        <Modal label={tr('Aperçu')} close={() => expand(false)}>
          <div className="rsZoom">{preview}</div>
        </Modal>
      ) : (
        preview
      )}
      <Button onClick={download} disabled={!art} busy={progress == null ? undefined : progress + ' %'}>
        <Download />
        {tr('Télécharger la vidéo')}
      </Button>
      {error && <small role="alert">{tr('Export indisponible sur ce navigateur.')}</small>}
    </>
  )
}

export function ReelPreview({ data, c, patch }: { data: Preview } & Form) {
  const { tr } = useLocale()
  const { content, loading, refresh, art } = data
  const available =
    content?.model.available &&
    (content.model.source || '') === c.source &&
    (!c.season || content.title.episodes.some((e) => e.s === c.season)) &&
    c.page === content.model.grid.index
  return (
    <aside id="studio-preview" className="rsPreview rsPanel">
      <div className="rsLine">
        <h2>
          <Clapperboard />
          {tr('Aperçu')}
        </h2>
        <span>9:16 · {c.duration} s</span>
        <IconButton label={tr('Actualiser')} onClick={refresh}>
          <RefreshCw />
        </IconButton>
      </div>
      {available ? (
        <Video model={content.model} art={art} canPage={c.mode === 'title'} patch={patch} />
      ) : (
        <div className="rsMissing">
          {loading ? (
            <Loader label={tr('Chargement…')} />
          ) : (
            <>
              <Film />
              {tr('Aucune note disponible pour cette sélection.')}
              <Button size="sm" onClick={refresh}>
                {tr('Réessayer')}
              </Button>
            </>
          )}
        </div>
      )}
      {available && content.caption && <p className="rsCaption">{content.caption}</p>}
      {available && !content.valid && (
        <small role="alert">
          {tr('Vérifie les notes, les variables et la longueur de la légende.')}
        </small>
      )}
    </aside>
  )
}

function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rsControl">
      <span>{label}</span>
      {children}
    </div>
  )
}

export function Content({ data, c, patch }: Form & { data: Preview }) {
  const { tr } = useLocale()
  const [finder, open] = useState(false)
  const live = c.mode === 'trending'
  const { title, trend, content } = data
  const select = (titleId: string) => {
    patch({ titleId, source: '', season: 0, page: 1 })
    open(false)
  }
  const selection = title && shareSelection(title, reelParams(c).toString())
  const seasons = Array.from(new Set(title?.episodes.map((e) => e.s)))
    .filter((s) => s > 0)
    .sort((a, b) => a - b)
  const options = selection?.options || [allSources]
  const poster =
    content?.title || trend?.card || (!live ? picks.find((p) => p.id === c.titleId) : undefined)
  return (
    <section className="rsPanel">
      <div className="rsLine">
        <h2>
          <Film />
          {tr('Contenu')}
        </h2>
        <Segmented
          label={tr('Contenu')}
          value={c.mode}
          options={[
            ['title', 'Un titre', Film],
            ['trending', 'Tendances', TrendingUp],
          ]}
          onChange={(v) =>
            patch({ mode: v === 'title' ? 'title' : 'trending', season: 0, source: '', page: 1 })
          }
        />
      </div>
      {live && (
        <>
          <div className="rsTwo">
            <Control label={tr('Classement')}>
              <Choice
                label={tr('Classement')}
                sources
                options={[allSources, 'TMDB', 'Trakt']}
                value={c.chart === 'all' ? allSources : c.chart}
                onChange={(v) => patch({ chart: v === allSources ? 'all' : (v as 'TMDB' | 'Trakt') })}
              />
            </Control>
            <Control label={tr('Catégorie')}>
              <Choice
                label={tr('Catégorie')}
                options={['Tout', 'Films', 'Séries']}
                value={c.category === 'all' ? 'Tout' : c.category === 'movie' ? 'Films' : 'Séries'}
                onChange={(v) =>
                  patch({
                    category: v === 'Tout' ? 'all' : v === 'Films' ? 'movie' : 'series',
                    source: '',
                  })
                }
              />
            </Control>
          </div>
          <Control label={tr('Sélection automatique')}>
            <Choice
              label={tr('Sélection automatique')}
              options={Array.from({ length: 11 }, (_, i) => String(i))}
              value={String(c.rank)}
              renderOption={(v) => (v === '0' ? tr('Alterner les titres du top 10') : '#' + v)}
              onChange={(v) => patch({ rank: Number(v) })}
            />
          </Control>
          <small>
            {tr(
              'Le classement et les notes sont relus à chaque publication. Si le titre ou la source manque, le créneau est ignoré.',
            )}
          </small>
        </>
      )}
      <div className="rsSelected">
        {poster?.poster ? <img src={poster.poster} alt="" /> : <Film />}
        <div>
          <strong>{poster?.name || (data.loading ? tr('Chargement…') : tr('Indisponible'))}</strong>
          <small>
            {[
              trend && '#' + trend.rank,
              poster?.year,
              title?.episodes.length ? title.episodes.length + ' ' + tr('épisodes') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        {live ? (
          <TrendingUp />
        ) : (
          <Button onClick={() => open(true)} size="sm">
            <Search />
            {tr('Changer')}
          </Button>
        )}
      </div>
      {finder && (
        <Modal label={tr('Rechercher un titre')} close={() => open(false)}>
          <Finder selection={[]} pending={false} onPick={(card) => select(card.id)} />
        </Modal>
      )}
      <div className="rsTwo">
        <Control label={tr('Source des notes')}>
          <Choice
            label={tr('Source des notes')}
            options={c.source && !options.includes(c.source) ? [...options, c.source] : options}
            value={c.source || allSources}
            renderOption={(v) =>
              v === allSources ? (
                <span className="shareAll">
                  <Layers />
                  {tr(allSources)}
                </span>
              ) : (
                <Source name={v} />
              )
            }
            hint={(v) => selection?.hints.get(v) || ''}
            onChange={(v) => patch({ source: v === allSources ? '' : v, page: 1 })}
          />
        </Control>
        {!live && !!seasons.length && (
          <Control label={tr('Saison')}>
            <Choice
              label={tr('Saison')}
              value={String(c.season)}
              options={['0', ...seasons.map(String)]}
              renderOption={(s) => (s === '0' ? tr('Toutes les saisons') : tr('Saison') + ' ' + s)}
              onChange={(s) => patch({ season: Number(s), source: '', page: 1 })}
            />
          </Control>
        )}
      </div>
      {seasons.length > 0 && (
        <label className="rsCheck">
          <input
            type="checkbox"
            checked={c.flipped}
            onChange={(e) => patch({ flipped: e.target.checked, page: 1 })}
          />
          <ArrowLeftRight />
          {tr('Inverser les axes')}
        </label>
      )}
    </section>
  )
}

const names = {
  title: 'Titre',
  score: 'Note',
  source: 'Source',
  url: 'Lien',
  rank: 'Rang',
  best: 'Meilleur épisode',
}
export function musicLabel(value: Music, tr: ReturnType<typeof useLocale>['tr']) {
  if (value === 'none') return tr('Sans musique')
  if (value === 'genre') return tr('Selon le genre du titre')
  if (value === 'daily') return tr('Un morceau différent chaque jour')
  return recordings[value].name
}

function Listen({ track, duration }: { track: Track; duration: number }) {
  const { tr } = useLocale()
  const active = useRef<AbortController | null>(null)
  const [state, set] = useState<'idle' | 'playing' | 'error'>('idle')
  useEffect(() => () => active.current?.abort(), [])
  async function listen() {
    if (active.current) {
      active.current.abort()
      set('idle')
      return
    }
    const task = new AbortController()
    active.current = task
    task.signal.onabort = () => {
      active.current = null
    }
    try {
      const ctx = new AudioContext()
      task.signal.addEventListener('abort', () => void ctx.close(), { once: true })
      set('playing')
      await ctx.resume()
      const source = ctx.createBufferSource()
      source.buffer = await reelAudio(track, duration, task.signal)
      if (task.signal.aborted) return
      source.onended = () => {
        if (!task.signal.aborted) {
          task.abort()
          set('idle')
        }
      }
      source.connect(ctx.destination)
      source.start()
    } catch {
      if (!task.signal.aborted) {
        task.abort()
        set('error')
      }
    }
  }
  return (
    <>
      <div className="rsLine">
        <Button size="sm" onClick={listen}>
          {state === 'playing' ? <Square /> : <Play />}
          {tr(state === 'playing' ? 'Arrêter' : 'Écouter')} · {duration} s
        </Button>
        <small>
          <a target="_blank" rel="noopener noreferrer" href="/music/CREDITS.md">
            Scott Buckley · CC BY 4.0
          </a>
        </small>
      </div>
      {state === 'error' && <small role="alert">{tr('Écoute indisponible.')}</small>}
    </>
  )
}

function MusicLibrary({
  selected,
  duration,
  choose,
  close,
}: {
  selected?: Track
  duration: number
  choose: (id: Track) => void
  close: () => void
}) {
  const { tr } = useLocale()
  const [query, search] = useState('')
  const [mood, filter] = useState<Mood | ''>('')
  const [preview, listen] = useState<Track | undefined>()
  const normalize = (text: string) =>
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
  const keywords = normalize(query).trim().split(/\s+/)
  const results = tracks.filter((id) => {
    const r = recordings[id]
    const text = normalize([r.name, ...r.tags].join(' '))
    return (!mood || matchesMood(id, mood)) && keywords.every((word) => text.includes(word))
  })
  return (
    <Modal label={tr('Bibliothèque musicale')} close={close} focusInput={false}>
      <div className="rsLibrary">
        <h2>{tr('Bibliothèque musicale')}</h2>
        <small>Scott Buckley · CC BY 4.0</small>
        <Field
          type="search"
          icon={Search}
          label={tr('Rechercher un morceau')}
          hideLabel
          placeholder={tr('Rechercher un morceau')}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            listen(undefined)
          }}
        />
        <div className="rsLine">
          <Choice
            label={tr('Ambiance')}
            value={mood || 'Tout'}
            options={['Tout', ...filters]}
            onChange={(v) => {
              filter(v === 'Tout' ? '' : (v as Mood))
              listen(undefined)
            }}
          />
          <small aria-live="polite">
            {results.length} / {tracks.length}
          </small>
        </div>
        <div className="rsSongs" key={query + mood}>
          {!results.length && <p>{tr('Aucun résultat')}</p>}
          {results.map((id) => (
            <div key={id} className="rsSong">
              <div className="rsLine">
                <button
                  type="button"
                  className="rsSongTitle"
                  aria-expanded={preview === id}
                  aria-label={tr('Écouter') + ' · ' + recordings[id].name}
                  onClick={() => listen(preview === id ? undefined : id)}
                >
                  {id === selected ? <Check size={16} /> : <Play size={16} />}
                  {recordings[id].name.split(' · ')[0]}
                </button>
                <Button size="sm" onClick={() => choose(id)}>
                  {tr('Choisir')}
                </Button>
              </div>
              {preview === id && <Listen key={id} track={id} duration={duration} />}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

export function Appearance({ c, patch, track }: Form & { track?: Track }) {
  const { tr } = useLocale()
  const [library, openLibrary] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  function insert(key: string) {
    const el = ref.current
    if (!el) return
    const token = '{' + key + '}'
    const start = el.selectionStart
    const text = c.caption.slice(0, start) + token + c.caption.slice(el.selectionEnd)
    if (text.length > 2200) return
    patch({ caption: text })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }
  return (
    <section className="rsPanel">
      <h2>
        <Palette />
        {tr('Style et légende')}
      </h2>
      <div className="rsTwo">
        <Control label={tr('Thème')}>
          <div className="rsColors">
            {(Object.keys(palettes) as ReelConfig['theme'][]).map((theme, i) => (
              <button
                type="button"
                key={theme}
                aria-label={tr(['Violet', 'Lagon', 'Rose'][i])}
                title={tr(['Violet', 'Lagon', 'Rose'][i])}
                aria-pressed={c.theme === theme}
                onClick={() => patch({ theme })}
                style={{
                  background: 'linear-gradient(140deg,' + palettes[theme].slice(0, 2).join(',') + ')',
                }}
              >
                {c.theme === theme && <Check />}
              </button>
            ))}
          </div>
        </Control>
        <Control label={tr('Durée')}>
          <Segmented
            label={tr('Durée')}
            value={String(c.duration)}
            options={['5', '7', '10', '15'].map((v) => [v, v + ' s'])}
            onChange={(v) => patch({ duration: Number(v) })}
          />
        </Control>
      </div>
      <Control label={tr('Musique')}>
        <Choice
          label={tr('Musique')}
          options={['genre', 'daily', ...(track && c.music === track ? [track] : []), 'none']}
          value={c.music ?? 'none'}
          renderOption={(v) => musicLabel(v as Music, tr)}
          onChange={(v) => patch({ music: v as Music })}
        />
        <Button size="sm" onClick={() => openLibrary(true)}>
          <Search />
          {tr('Bibliothèque musicale')} · {tracks.length}
        </Button>
        {library && (
          <MusicLibrary
            selected={track}
            duration={c.duration}
            close={() => openLibrary(false)}
            choose={(id) => {
              patch({ music: id })
              openLibrary(false)
            }}
          />
        )}
        {track && !library && (
          <>
            {(c.music === 'daily' || c.music === 'genre') && <small>{recordings[track].name}</small>}
            <Listen key={track + c.duration} track={track} duration={c.duration} />
          </>
        )}
      </Control>
      <div className="rsTwo">
        <Field
          label={tr('Accroche')}
          value={c.hook}
          placeholder={tr('Facultatif')}
          maxLength={64}
          onChange={(e) => patch({ hook: e.target.value })}
        />
        <Field
          label={tr('Signature')}
          value={c.author}
          maxLength={36}
          placeholder="@watchpeakapp"
          onChange={(e) => patch({ author: e.target.value })}
        />
      </div>
      <Control label={tr('Langue de la vidéo')}>
        <Choice
          label={tr('Langue de la vidéo')}
          options={locales}
          value={c.locale}
          renderOption={(v) => languages[v as Locale].name}
          onChange={(v) => patch({ locale: v as Locale })}
        />
      </Control>
      <label className="rsControl">
        <span>
          {tr('Légende Instagram')} <small>{c.caption.length} / 2200</small>
        </span>
        <textarea
          rows={4}
          ref={ref}
          value={c.caption}
          maxLength={2200}
          onChange={(e) => patch({ caption: e.target.value })}
        />
      </label>
      <div className="rsChips">
        {variables
          .filter((v) => v !== 'rank' || c.mode === 'trending')
          .map((v) => (
            <button type="button" key={v} title={'{' + v + '}'} onClick={() => insert(v)}>
              <Plus />
              {tr(names[v])}
            </button>
          ))}
      </div>
      <label className="rsCheck">
        <input type="checkbox" checked={c.feed} onChange={(e) => patch({ feed: e.target.checked })} />
        {tr('Afficher aussi dans le fil Instagram')}
      </label>
    </section>
  )
}

const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')]
export function Slots({ runs, zone, music }: { runs: number[]; zone: string; music?: Music }) {
  const { tag, tr } = useLocale()
  const fmt = new Intl.DateTimeFormat(tag, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  })
  return (
    <div className="rsSlots">
      <div>
        <CalendarDays />
        {tr('Prochains créneaux')} · {zone}
      </div>
      {runs.length ? (
        <ul>
          {runs.map((t) => (
            <li key={t}>
              {fmt.format(t)}
              {music === 'daily' &&
                ' · ' + recordings[trackFor(music, localDay(new Date(t), zone))!].name}
            </li>
          ))}
        </ul>
      ) : (
        <small>{tr('Choisis au moins un créneau à venir.')}</small>
      )}
    </div>
  )
}
export function Planning({
  c,
  patch,
  runs,
  placeholder,
}: Form & { runs: number[]; placeholder: string }) {
  const { tag, tr } = useLocale()
  const clock = (i: number, time: string) =>
    patch({ times: c.times.map((t, j) => (i === j ? time : t)) })
  const next = ['12:00', '18:00', '09:00', '20:00'].find((t) => !c.times.includes(t))!
  const fmt = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' })
  const full = new Intl.DateTimeFormat(tag, { weekday: 'long', timeZone: 'UTC' })
  return (
    <section className="rsPanel">
      <div className="rsLine">
        <h2>
          <CalendarClock />
          {tr('Programmation')}
        </h2>
        <Segmented
          label={tr('Fréquence')}
          value={c.repeat ? 'repeat' : 'once'}
          options={[
            ['once', 'Une fois'],
            ['repeat', 'Chaque semaine'],
          ]}
          onChange={(v) =>
            patch({
              repeat: v === 'repeat',
              times: v === 'once' ? c.times.slice(0, 1) : c.times,
              end: '',
            })
          }
        />
      </div>
      <Field
        label={tr('Nom de la programmation')}
        maxLength={90}
        value={c.name}
        placeholder={placeholder}
        onChange={(e) => patch({ name: e.target.value })}
      />
      {c.repeat && (
        <>
          <div className="rsChips">
            <button
              type="button"
              onClick={() => patch({ days: [1, 2, 3, 4, 5, 6, 7] })}
              aria-pressed={c.days.length === 7}
            >
              {tr('Tous les jours')}
            </button>
            <button
              type="button"
              aria-pressed={c.days.length === 5 && c.days.every((d) => d <= 5)}
              onClick={() => patch({ days: [1, 2, 3, 4, 5] })}
            >
              {tr('Du lundi au vendredi')}
            </button>
            <button
              type="button"
              aria-pressed={c.days.length === 2 && c.days.every((d) => d >= 6)}
              onClick={() => patch({ days: [6, 7] })}
            >
              {tr('Week-end')}
            </button>
          </div>
          <div className="rsDays">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
              const checked = c.days.includes(day)
              const d = Date.UTC(2024, 0, day)
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={checked}
                  aria-label={full.format(d)}
                  onClick={() =>
                    patch({ days: checked ? c.days.filter((n) => n !== day) : [...c.days, day] })
                  }
                >
                  {fmt.format(d).replace('.', '')}
                </button>
              )
            })}
          </div>
        </>
      )}
      <div className="rsTwo">
        <Field
          type="date"
          label={tr(c.repeat ? 'Début' : 'Date')}
          value={c.start}
          onChange={(e) => patch({ start: e.target.value })}
        />
        {c.repeat && (
          <Field
            type="date"
            label={tr('Fin facultative')}
            min={c.start}
            value={c.end}
            onChange={(e) => patch({ end: e.target.value })}
          />
        )}
      </div>
      <Control label={tr('Fuseau horaire')}>
        <Choice
          label={tr('Fuseau horaire')}
          value={c.zone}
          options={zones.includes(c.zone) ? zones : [c.zone, ...zones]}
          onChange={(zone) => patch({ zone })}
        />
      </Control>
      <div className="rsTimes">
        {c.times.map((t, i) => (
          <div key={i}>
            <Field
              type="time"
              value={t}
              label={tr('Heure') + ' ' + (i + 1)}
              hideLabel
              onChange={(e) => clock(i, e.target.value)}
            />
            {c.times.length > 1 && (
              <IconButton
                variant="ghost"
                size="sm"
                label={tr('Retirer') + ' ' + t}
                onClick={() => patch({ times: c.times.filter((_, k) => i !== k) })}
              >
                <X />
              </IconButton>
            )}
          </div>
        ))}
        {c.repeat && c.times.length < 3 && (
          <Button variant="ghost" size="sm" onClick={() => patch({ times: [...c.times, next] })}>
            <Clock3 />
            {tr('Ajouter une heure')}
          </Button>
        )}
      </div>
      <Slots runs={runs} zone={c.zone} music={c.music} />
    </section>
  )
}

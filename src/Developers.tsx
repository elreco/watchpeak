import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  FileJson,
  KeyRound,
  Play,
  Plus,
  X,
  RotateCcw,
  Terminal,
  Waypoints,
} from 'lucide-react'
import { audienceSources, type AudienceData } from '../shared/audience.ts'
import { comparisonLimit } from '../shared/compare.ts'
import { allSources } from '../shared/analytics.ts'
import { Source } from './ui/Source.tsx'
import { useResource } from './useResource.ts'
import { useLocale } from './Locale.tsx'
import { Button, Choice, Field, IconButton, Loader, Segmented } from './ui/components.tsx'
import { home, validId, scoreText } from '../shared/model.ts'
import { picks } from '../shared/picks.ts'
import { scale } from './ui/scale.ts'
import {
  demoScores,
  toolNames,
  tools,
  isList,
  parseScores,
  monthlyLimit,
  sequenceStats,
  type ToolName,
} from '../shared/studio.ts'
import { assistantConfig, makeRequest, snippet } from '../shared/requests.ts'
import './developers.css'

export function CopyText({ value, label }: { value: string; label?: string }) {
  const { tr } = useLocale()
  const [state, set] = useState('')
  useEffect(() => {
    set('')
  }, [value])
  useEffect(() => {
    if (!state) return
    const t = setTimeout(() => set(''), 2500)
    return () => clearTimeout(t)
  }, [state])
  return (
    <span className="copyCode">
      <IconButton
        label={tr(state === 'done' ? 'Copié' : label || 'Copier')}
        variant="ghost"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('done')
          } catch {
            set('failed')
          }
        }}
      >
        {state === 'done' ? <Check /> : state === 'failed' ? <CircleAlert /> : <Copy />}
      </IconButton>
      {state && <span role="status">{tr(state === 'done' ? 'Copié' : 'Copie impossible')}</span>}
    </span>
  )
}
const errText: Record<number, string> = {
  400: 'Vérifie les paramètres.',
  401: 'Clé API requise.',
  403: 'Clé invalide ou accès Studio inactif.',
  429: 'Limite atteinte. Vérifie ton quota et la fréquence des appels.',
  503: 'Service indisponible. Réessaie dans un instant.',
}
function downloadJson(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.download = 'watchpeak.json'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
function EndpointCode({ text }: { text: string }) {
  return (
    <div className="copyLine">
      <code>{text}</code>
      <CopyText value={text} />
    </div>
  )
}
type Result = { data: unknown; code: number; duration: number; remaining?: number }
function Code({ value }: { value: string }) {
  return (
    <pre tabIndex={0}>
      <code>
        {value.split(/("(?:[^"\\]|\\.)*"|\b(?:true|false|null|\d+\.?\d*)\b)/g).map((part, i, arr) =>
          i % 2 ? (
            <span
              key={i}
              className={
                arr[i + 1]?.trimStart().startsWith(':')
                  ? 'devProp'
                  : part.startsWith('"')
                    ? 'devString'
                    : 'devNum'
              }
            >
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </code>
    </pre>
  )
}
function EpisodeStrip({ episodes }: { episodes: AudienceData['episodes'] }) {
  return (
    <div className="devEpisodes">
      {episodes.map((ep) => {
        const color = scale(ep.average)
        return (
          <div key={ep.episode} title={ep.name}>
            <small>E{ep.episode}</small>
            <span
              className="ratingTile"
              data-empty={ep.average == null}
              style={{ backgroundColor: color.fill, color: color.ink }}
            >
              {scoreText(ep.average)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
function LiveExample() {
  const { tr, local } = useLocale()
  const { data, error, loading, retry } = useResource<AudienceData>('/v1/audience/' + home + '?season=1')
  return (
    <figure className="devIllustration" aria-busy={loading}>
      {import.meta.env.HAS_COVER && <img src="/breaking-bad.jpg" alt="" fetchPriority="high" />}
      <figcaption>
        <span>
          <b data-action="GET">GET</b> /v1/audience/{home}?season=1
        </span>
        <div>
          <small>{tr('Saison 1')}</small>
          <a href={local('/title/' + home)}>
            Breaking Bad <ArrowUpRight size={19} />
          </a>
        </div>
      </figcaption>
      <div className="devFilmData">
        {loading ? (
          <Loader label={tr('Chargement…')} />
        ) : !data || error ? (
          <Button size="sm" onClick={retry}>
            <RotateCcw />
            {tr('Réessayer')}
          </Button>
        ) : (
          <>
            <EpisodeStrip episodes={data.episodes} />
            <div className="devFilmSources">
              {data.ratings.map((r) => (
                <span key={r.source}>
                  <Source name={r.source} />
                  <b>{scoreText(r.score)}</b>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </figure>
  )
}

function ResponseSummary({ data, more }: { data: AudienceData; more: (offset: number) => void }) {
  const { tr, tag } = useLocale()
  return (
    <div className="responseSummary">
      <div>
        <strong>{data.name}</strong>
        <b>
          {tr('Moyenne')} · {scoreText(data.average)}
          {data.average !== null && '/10'}
        </b>
      </div>
      {data.ratings.map((r) => (
        <div key={r.source}>
          <Source name={r.source} />
          <small>
            {r.votes != null
              ? r.votes.toLocaleString(tag) + ' ' + tr(r.votes === 1 ? 'note' : 'notes')
              : '—'}
          </small>
          <b>{r.metric === 'positive_percent' ? r.raw : scoreText(r.score)}</b>
        </div>
      ))}
      {!data.ratings.length && <p>{tr('Aucun relevé disponible pour ce titre.')}</p>}
      {!!data.episodes.length && <EpisodeStrip episodes={data.episodes} />}
      {data.season !== null && !data.episodes.length && <p>{tr('Aucun épisode pour cette saison.')}</p>}
      {data.nextOffset !== null && (
        <Button size="sm" onClick={() => more(data.nextOffset!)}>
          {tr('Épisodes suivants')} <ArrowRight />
        </Button>
      )}
    </div>
  )
}

function Assistant({ origin }: { origin: string }) {
  const { tr } = useLocale()
  const [studio, select] = useState(false)
  const [client, setClient] = useState('Claude Code')
  const config = assistantConfig(origin, client, studio)
  const prompt = tr(
    'Utilise find_titles pour trouver Breaking Bad, puis audience_ratings avec season=1. Compare les épisodes sur IMDb et Watch Peak et indique les notes manquantes.',
  )
  return (
    <section className="assistantSetup" id="mcp">
      <div>
        <h2>{tr('Connecter un assistant IA')}</h2>
        <p>
          {tr(
            'Ajoute cette adresse comme serveur MCP en mode HTTP ou copie la configuration de ton assistant.',
          )}
        </p>
        <EndpointCode text={origin + '/mcp'} />
        <div className="tryPrompt">
          <Waypoints />
          <p>{prompt}</p>
          <CopyText value={prompt} />
        </div>
      </div>
      <div className="devCode">
        <div className="devBar">
          <Choice
            label={tr('Assistant')}
            value={client}
            onChange={setClient}
            options={['Claude Code', 'Codex']}
          />
          <Segmented
            value={studio ? 'studio' : 'free'}
            onChange={(v) => select(v === 'studio')}
            label={tr('Accès')}
            options={[
              ['free', 'Gratuit'],
              ['studio', 'Studio'],
            ]}
          />
          <CopyText value={config} />
        </div>
        <div className="configPath">
          <code>{client === 'Codex' ? '~/.codex/config.toml' : '.mcp.json'}</code>
        </div>
        <Code value={config} />
        {studio && <p>{tr('Définis WATCHPEAK_KEY dans ton environnement. Ne publie jamais ta clé.')}</p>}
      </div>
    </section>
  )
}

export function Developers({ origin }: { origin: string }) {
  const { tr, local, tag } = useLocale()
  const [name, choose] = useState<ToolName>('audience_ratings')
  const [source, setSource] = useState(allSources)
  const [season, setSeason] = useState('1')
  const [offset, setOffset] = useState(0)
  const [found, setFound] = useState<Record<string, string>>({})
  const titleName = (id: string) => found[id] ?? picks.find((x) => x.id === id)?.name ?? id
  const ids = [...new Set([...Object.keys(found), ...picks.map((x) => x.id)])]
  const [mode, setMode] = useState('rest')
  const [lang, setLang] = useState('cURL')
  const [query, search] = useState('Breaking Bad')
  const [id, pick] = useState(home)
  const [others, compare] = useState(['series-tt0944947'])
  const [series, edit] = useState(demoScores.join(', '))
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  useEffect(() => {
    function clearKey() {
      setKey('')
    }
    window.addEventListener('pagehide', clearKey)
    return () => window.removeEventListener('pagehide', clearKey)
  }, [])
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [busy, working] = useState(false)
  const [view, setView] = useState('code')
  const active = useRef<AbortController | null>(null)
  const item = tools[name]
  const mcp = mode === 'mcp'
  const scores = parseScores(series)
  const useSeason = name === 'audience_ratings' && !/^(movie|game)-/.test(id) && !!season
  const input =
    name === 'audience_ratings'
      ? {
          id,
          ...(source !== allSources ? { source } : {}),
          ...(useSeason ? { season: Number(season), ...(offset ? { offset } : {}) } : {}),
        }
      : name === 'find_titles'
        ? { q: query.trim() }
        : name === 'compare_titles'
          ? { ids: [id, ...others], includeAudience: true }
          : name === 'analyze_ratings'
            ? { scores: scores ?? [] }
            : { id }
  const req = makeRequest(origin, name, input, mcp)
  const code = snippet(lang, req)
  const invalid =
    name === 'find_titles'
      ? !query.trim()
      : name === 'compare_titles'
        ? !isList([id, ...others])
        : name === 'analyze_ratings'
          ? !scores
          : !validId.test(id) || (useSeason && !/^[1-9]\d{0,3}$/.test(season))
  const analysis = name === 'analyze_ratings' && scores ? sequenceStats(scores) : undefined
  const preview = !key ? analysis : undefined
  const raw = error ? '' : JSON.stringify(result?.data ?? preview, null, 2)
  const clear = () => {
    setOffset(0)
    active.current?.abort()
    working(false)
    setResult(undefined)
    setError('')
  }
  function select(next: ToolName) {
    if (next === 'compare_titles')
      compare((old) => (old.includes(id) ? [ids.find((v) => v !== id)!] : old))
    clear()
    choose(next)
    setView(next === 'analyze_ratings' ? 'data' : 'code')
    if (location.hash !== '#' + next) window.history.replaceState(null, '', '#' + next)
  }
  useEffect(() => {
    function route() {
      const hash = location.hash.slice(1)
      if (toolNames.includes(hash as ToolName)) {
        select(hash as ToolName)
        document.querySelector('.workbench')?.scrollIntoView({ block: 'start' })
      }
      if (hash === 'mcp') {
        clear()
        setMode('mcp')
      }
    }
    route()
    window.addEventListener('hashchange', route)
    return () => {
      window.removeEventListener('hashchange', route)
      active.current?.abort()
    }
  }, [])
  async function run(pageOffset?: number) {
    const next =
      typeof pageOffset === 'number'
        ? makeRequest(origin, name, { ...input, offset: pageOffset }, mcp)
        : req
    if (invalid || busy) return
    if (typeof pageOffset === 'number') setOffset(pageOffset)
    // Each input change clears the result. A rerun of the same request can
    // keep the previous response visible until the replacement arrives.
    setError('')
    setView('data')
    if (item.paid && !/^wp_[0-9a-f]{64}$/.test(key)) {
      setError(key ? errText[403] : errText[401])
      return
    }
    const controller = new AbortController()
    active.current = controller
    working(true)
    const start = performance.now()
    try {
      const response = await fetch(next.url, {
        method: next.method,
        body: next.body,
        headers: { ...next.headers, ...(item.paid ? { Authorization: 'Bearer ' + key } : {}) },
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]),
      })
      if (controller.signal.aborted) return
      if (!response.ok) {
        setError(errText[response.status] ?? errText[503])
        return
      }
      const payload = await response.json()
      if (controller.signal.aborted) return
      const data = mcp ? JSON.parse(payload.result.content[0].text) : payload
      if (mcp && payload.result.isError) {
        setError(errText[data.status] ?? errText[503])
        return
      }
      if (!controller.signal.aborted)
        setResult({
          data,
          code: response.status,
          duration: Math.round(performance.now() - start),
          remaining: data?.remaining,
        })
    } catch {
      if (!controller.signal.aborted) setError(errText[503])
    } finally {
      if (!controller.signal.aborted) working(false)
    }
  }
  const titleSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <div className="devTitleSelect">
      <strong>{label}</strong>
      <Choice
        label={label}
        value={value}
        onChange={(v) => {
          clear()
          onChange(v)
        }}
        options={
          name === 'compare_titles'
            ? ids.filter((v) => v === value || ![id, ...others].includes(v))
            : ids
        }
        renderOption={titleName}
        hint={(v) => v}
      />
    </div>
  )
  const rows = error ? undefined : result?.data
  const empty =
    rows &&
    typeof rows === 'object' &&
    (('overall' in rows &&
      rows.overall === null &&
      'episodes' in rows &&
      Array.isArray(rows.episodes) &&
      !rows.episodes.length) ||
      ('observations' in rows && Array.isArray(rows.observations) && !rows.observations.length))
  const info = error ? undefined : result?.remaining
  return (
    <main className="wrap devHub">
      <div className="devHero">
        <div className="devIntro">
          <h1>{tr('API et MCP')}</h1>
          <p>
            {tr(
              'Récupère les notes du public, plateforme par plateforme. Utilise l’API dans ton code ou laisse ton assistant IA interroger Watch Peak avec le MCP.',
            )}
          </p>
          <div className="actions">
            <a
              href="#console"
              className="button"
              data-variant="primary"
              onClick={() => {
                setMode('rest')
                select('audience_ratings')
              }}
            >
              <Terminal />
              {tr('Tester l’API')}
            </a>
            <a href="#mcp" className="button">
              <Waypoints />
              {tr('Connecter mon assistant')}
            </a>
          </div>
          <div className="devShortcuts">
            <a href="/openapi.json" download="watchpeak-openapi.json">
              <FileJson />
              OpenAPI
            </a>
            <a href={local('/workspace#studio')}>
              <KeyRound />
              {tr('Ma clé API')}
            </a>
          </div>
        </div>
        <LiveExample />
      </div>
      <section id="console" className="workbench" aria-label={tr('Console interactive')}>
        <aside className="devMenu">
          <strong>{tr('Console interactive')}</strong>
          {[false, true].map((paid) => (
            <div key={String(paid)} className="devGroup">
              <small>{paid ? 'Studio' : tr('Gratuit')}</small>
              {toolNames
                .filter((n) => tools[n].paid === paid)
                .map((n) => (
                  <button key={n} aria-pressed={name === n} onClick={() => select(n)}>
                    <b data-action={tools[n].method}>{mcp ? 'MCP' : tools[n].method}</b>
                    {tr(tools[n].title)}
                  </button>
                ))}
            </div>
          ))}
          <a className="textLink" href={local('/pricing?plan=studio&from=console#studio')}>
            {tr('Découvrir Studio')}
            <ArrowRight />
          </a>
        </aside>
        <div className="devMain">
          <div className="devBar">
            <div className="devMobile">
              <Choice
                value={name}
                onChange={(v) => select(v as ToolName)}
                label={tr('Opération')}
                options={toolNames}
                renderOption={(v) => tr(tools[v as ToolName].title)}
                hint={(v) => (tools[v as ToolName].paid ? 'Studio' : tr('Gratuit'))}
              />
            </div>
            <h2>{tr(item.title)}</h2>
            <Segmented
              label={tr('Protocole')}
              value={mode}
              onChange={(v) => {
                clear()
                setMode(v)
              }}
              options={[
                ['rest', 'REST'],
                ['mcp', 'MCP'],
              ]}
            />
          </div>
          <p>{tr(item.hint)}</p>
          <div className="requestLine">
            <b data-action={req.method}>{req.method}</b>
            <code>
              {req.url.slice(origin.length)}
              {mcp ? ' · ' + name : ''}
            </code>
            <CopyText value={req.url} label={tr('Copier le lien')} />
          </div>
          <div className="devInputs">
            {name === 'find_titles' ? (
              <Field
                label={tr('Titre')}
                value={query}
                maxLength={100}
                onChange={(e) => {
                  clear()
                  search(e.target.value)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void run()
                }}
              />
            ) : name === 'analyze_ratings' ? (
              <Field
                label={tr('Notes sur 10')}
                maxLength={8192}
                value={series}
                onChange={(e) => {
                  clear()
                  edit(e.target.value)
                }}
                action={
                  <IconButton
                    label={tr('Réinitialiser')}
                    variant="ghost"
                    onClick={() => {
                      clear()
                      edit(demoScores.join(', '))
                    }}
                  >
                    <RotateCcw />
                  </IconButton>
                }
              />
            ) : (
              <>
                {titleSelect(id, pick, tr('Titre') + (name === 'compare_titles' ? ' 1' : ''))}
                {name === 'audience_ratings' && (
                  <>
                    <div className="devTitleSelect">
                      <strong>{tr('Source des notes')}</strong>
                      <Choice
                        label={tr('Source des notes')}
                        value={source}
                        options={[allSources, ...audienceSources]}
                        sources
                        onChange={(v) => {
                          clear()
                          setSource(v)
                        }}
                      />
                    </div>
                    {!/^(movie|game)-/.test(id) && (
                      <Field
                        type="number"
                        min={1}
                        max={9999}
                        label={tr('Saison')}
                        placeholder={tr('Aucune')}
                        value={season}
                        onChange={(e) => {
                          clear()
                          setSeason(e.target.value)
                        }}
                      />
                    )}
                  </>
                )}
                {name === 'compare_titles' && (
                  <>
                    {others.map((other, i) => (
                      <div key={i} className="comparePick">
                        {titleSelect(
                          other,
                          (v) => compare(others.map((a, j) => (i === j ? v : a))),
                          tr('Titre') + ' ' + (i + 2),
                        )}
                        {others.length > 1 && (
                          <IconButton
                            variant="ghost"
                            label={tr('Retirer') + ' ' + titleName(other)}
                            onClick={() => {
                              clear()
                              compare(others.filter((_, j) => i !== j))
                            }}
                          >
                            <X />
                          </IconButton>
                        )}
                      </div>
                    ))}
                    {others.length + 1 < comparisonLimit && (
                      <Button
                        onClick={() => {
                          clear()
                          compare([...others, ids.find((v) => ![id, ...others].includes(v))!])
                        }}
                      >
                        <Plus />
                        {tr('Ajouter un titre')}
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
            {!item.paid && (
              <Button
                variant="primary"
                busy={busy ? tr('Chargement…') : undefined}
                disabled={invalid}
                onClick={() => void run()}
              >
                <Play />
                {tr('Exécuter')}
              </Button>
            )}
          </div>
          {invalid && (
            <small role="alert">
              {tr(
                name === 'compare_titles'
                  ? 'Choisis 2 à 5 titres différents.'
                  : 'Vérifie les paramètres.',
              )}
            </small>
          )}
          {item.paid && !key && (
            <div className="studioPrompt">
              <span>
                {tr('200 000 requêtes par mois')} · 99 €/{tr('mois')}
              </span>
              <a href={local('/pricing?plan=studio&from=console#studio')}>
                {tr('Découvrir Studio')} <ArrowRight />
              </a>
            </div>
          )}
          {item.paid && !key && !showKey && name === 'analyze_ratings' ? (
            <button className="showKey" onClick={() => setShowKey(true)}>
              <KeyRound /> {tr('Utiliser ma clé Studio')}
            </button>
          ) : item.paid ? (
            <div className="devInputs">
              <Field
                type="password"
                autoComplete="off"
                spellCheck={false}
                label={tr('Clé API') + ' · Studio'}
                placeholder="wp_…"
                value={key}
                action={
                  key ? (
                    <IconButton
                      variant="ghost"
                      label={tr('Effacer la clé')}
                      onClick={() => {
                        clear()
                        setKey('')
                      }}
                    >
                      <X />
                    </IconButton>
                  ) : null
                }
                onChange={(e) => {
                  clear()
                  setKey(e.target.value.trim())
                }}
              />
              <Button
                variant="primary"
                busy={busy ? tr('Chargement…') : undefined}
                disabled={invalid || !key}
                onClick={() => void run()}
              >
                <Play />
                {tr('Exécuter')}
              </Button>
            </div>
          ) : null}
          {item.paid && key && (
            <small>
              {tr(
                'Chaque exécution utilise une requête Studio. La clé reste en mémoire dans cet onglet.',
              )}
            </small>
          )}
          <div className="devCode" aria-busy={busy}>
            <div className="devBar">
              <Segmented
                label={tr('Affichage')}
                value={view}
                onChange={setView}
                options={[
                  ['data', 'Réponse'],
                  ['code', 'Code'],
                ]}
              />
              {view === 'code' ? (
                <Choice
                  label={tr('Langage')}
                  options={['cURL', 'JavaScript', 'Python']}
                  value={lang}
                  onChange={setLang}
                />
              ) : busy && result ? (
                <Loader compact label={tr('Chargement…')} />
              ) : result && !error ? (
                <small className="okStatus" role="status">
                  {result.code} OK · {result.duration} ms
                </small>
              ) : preview ? (
                <small>{tr('Aperçu local')}</small>
              ) : null}
              <div className="actions">
                {view === 'data' && raw && (
                  <IconButton
                    variant="ghost"
                    label={tr('Télécharger le JSON')}
                    onClick={() => downloadJson(raw)}
                  >
                    <Download />
                  </IconButton>
                )}
                {(view === 'code' || raw) && <CopyText value={view === 'code' ? code : raw} />}
              </div>
            </div>
            {view === 'code' ? (
              <Code value={code} />
            ) : busy && !raw ? (
              <div className="devBlank">
                <Loader label={tr('Chargement…')} />
              </div>
            ) : error ? (
              <div className="devBlank" role="alert">
                <CircleAlert />
                {tr(error)}
              </div>
            ) : raw ? (
              <>
                {name === 'audience_ratings' && rows != null && (
                  <ResponseSummary data={rows as AudienceData} more={(v) => void run(v)} />
                )}
                {analysis && scores && (
                  <div className="devSample">
                    {preview && <small>{tr('Simulation dans le navigateur, sans appel API.')}</small>}
                    <div className="miniHeat">
                      {scores.map((n, i) => (
                        <span
                          key={i}
                          className="ratingTile"
                          title={'E' + (i + 1)}
                          data-empty={n == null}
                          style={{ backgroundColor: scale(n).fill, color: scale(n).ink }}
                        >
                          {scoreText(n)}
                        </span>
                      ))}
                    </div>
                    <div className="devStats">
                      {[
                        ['Moyenne', analysis.mean],
                        ['Médiane', analysis.median],
                        ['Meilleure note', analysis.best?.score],
                        ['Écart-type', analysis.standardDeviation],
                      ].map(([label, v]) => (
                        <div key={label}>
                          <small>{tr(String(label))}</small>
                          <strong>{v}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {Array.isArray(rows) && !rows.length && <p>{tr('Aucun résultat dans la sélection.')}</p>}
                {!!empty && <p>{tr('Aucun relevé disponible pour ce titre.')}</p>}
                {Array.isArray(rows) && rows.length > 0 && (
                  <div className="foundList">
                    {rows.map((row) => (
                      <button
                        key={row.id}
                        className="useFound"
                        onClick={() => {
                          setFound((old) => ({ ...old, [row.id]: row.name }))
                          pick(row.id)
                          setSource(allSources)
                          setSeason('')
                          select('audience_ratings')
                          document.getElementById('console')?.scrollIntoView()
                        }}
                      >
                        {row.name} {row.year} · {tr('Notes du public')} <ChevronRight />
                      </button>
                    ))}
                  </div>
                )}
                <Code value={raw} />
                {typeof info === 'number' && (
                  <div className="quota">
                    <span>
                      {tr('Requêtes restantes')} · {info.toLocaleString(tag)} /{' '}
                      {monthlyLimit.toLocaleString(tag)}
                    </span>
                    <meter min={0} max={monthlyLimit} value={info} />
                  </div>
                )}
              </>
            ) : (
              <div className="devBlank">
                <Terminal />
                <span>{tr('Exécute la requête pour voir le résultat ici.')}</span>
              </div>
            )}
          </div>
        </div>
      </section>
      <div className="devFoot">
        <small>{tr('60 requêtes par minute par adresse IP, API et MCP confondus.')}</small>
        <a className="textLink" href={local('/pricing?plan=studio&from=console#studio')}>
          {tr('Comparer les offres')} <ArrowUpRight />
        </a>
      </div>
      <Assistant origin={origin} />
      <section className="devGuide">
        <h2>{tr('Référence rapide')}</h2>
        <div>
          <h3>{tr('Lire une réponse')}</h3>
          <p>
            {tr(
              'average est la moyenne des plateformes sur 10. ratings détaille chaque source avec sa note d’origine (raw) et son nombre de notes (votes). Une valeur null indique une donnée absente.',
            )}
          </p>
          <p>
            {tr(
              'Sans saison, tu obtiens la fiche et les saisons disponibles. Pour la suite des épisodes, passe nextOffset dans offset avec les mêmes filtres.',
            )}
          </p>
          <h3>{tr('Authentification')}</h3>
          <p>
            {tr(
              'La recherche et les notes sont accessibles sans clé. Pour Studio, crée une clé dans ton espace et envoie-la dans cet en-tête.',
            )}
          </p>
          <EndpointCode text="Authorization: Bearer $WATCHPEAK_KEY" />
        </div>
        <div>
          <h3>{tr('Quotas et erreurs')}</h3>
          <p>
            {tr(
              'Le quota Studio est partagé entre REST et MCP. Il repart à zéro le premier jour du mois en UTC.',
            )}
          </p>
          <dl>
            {Object.entries(errText).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{tr(v)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </main>
  )
}

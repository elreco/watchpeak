import { titlePath } from '../shared/pages.ts'
import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  Check,
  ChartNoAxesColumn,
  Radio,
  Clapperboard,
  Telescope,
  Users,
  Copy,
  Download,
  LockKeyhole,
} from 'lucide-react'
import { ListShortcut } from './WatchlistPage.tsx'
import type { useAccount } from './account.tsx'
import { CopyText } from './Developers.tsx'
import { useLocale } from './Locale.tsx'
import { Button, Field, Loader, Segmented, Choice, RepositoryLink, Modal } from './ui/components.tsx'
import { EmptyState, PanelLoading } from './ui/feedback.tsx'
import { placement, plans, pollId, type Plan } from '../shared/plans.ts'
import { picks } from '../shared/picks.ts'
import { mean, scoreText, type Title } from '../shared/model.ts'
import { RatingButton, RatingChoices } from './ui/RatingTile.tsx'
import { ratingTone, tileDimensions } from '../shared/ratingTile.ts'
import { band, measures } from '../shared/analytics.ts'
import './commerce.css'

type Props = { account: ReturnType<typeof useAccount>; signIn: () => void }
type Membership = { plan: 'free' | Plan['tier']; customer: boolean; until?: string; ending?: boolean }
type Poll = {
  id: string
  title_id: string
  label: string
  season: number
  episodes: number
  closed: boolean
  owner: boolean
  voters: number
  scores: Record<number, { mean: number; count: number; mine: number | null }>
}
const capabilities = {
  free: [
    'Votes, grilles et partage',
    'Export de tes notes',
    'Une campagne de vote',
    'Recherche et notes par API et MCP',
  ],
  plus: ['Studio de partage', 'Bilan personnel', 'Répartition de tes notes', 'Moyennes par titre'],
  creator: ['Tout Plus', 'Jusqu’à 500 campagnes', 'Grilles de vote à partager'],
  studio: [
    'Toutes les fonctions de Creator',
    'Historique de la communauté',
    'Comparer des titres',
    'Analyser mes notes',
  ],
}
const names = { free: 'Gratuit', plus: 'Plus', creator: 'Creator', studio: 'Studio' }
const errorText = 'Impossible de continuer. Réessaie dans une minute.'
const series = picks.filter((x) => ['series', 'anime'].includes(x.kind))
const titleName = (id: string) => picks.find((x) => x.id === id)?.name ?? id

export function Commerce({ path, account, signIn }: Props & { path: string }) {
  const { tr, local, tag } = useLocale()
  const { user, db, pending } = account
  const [member, setMember] = useState<Membership>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState('')
  const [conflict, setConflict] = useState<{ offer: Plan; requested: Plan; replace: string }>()
  const [status, setStatus] = useState({ portal: false, checkout: false, loaded: false })
  const [annual, setAnnual] = useState(false)
  const [preview, showPreview] = useState(false)
  const [focus, highlight] = useState('plus')
  const [syncing, setSyncing] = useState(false)
  const [studioFocus, focusKey] = useState(false)
  useEffect(() => {
    if (path === '/workspace' && studioFocus && member && !syncing)
      document.getElementById('studio')?.scrollIntoView({ block: 'start' })
  }, [path, studioFocus, member?.plan, syncing])
  useEffect(() => {
    const search = new URLSearchParams(location.search)
    const tier = search.get('plan')
    focusKey(location.hash === '#studio')
    const chooseFromLocation = () => {
      const requested = location.hash.slice(1)
      if (plans.some((p) => p.tier === requested)) highlight(requested)
      else if (tier && plans.some((p) => p.tier === tier)) highlight(tier)
    }
    chooseFromLocation()
    if (tier === 'plus') setAnnual(search.get('cycle') === 'year')
    window.addEventListener('hashchange', chooseFromLocation)
    return () => window.removeEventListener('hashchange', chooseFromLocation)
  }, [])
  useEffect(() => {
    if (path === '/poll') return
    const controller = new AbortController()
    void fetch('/api/billing/status', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
    })
      .then((r) => r.json())
      .then((data) =>
        setStatus({ portal: data.portal === true, checkout: data.checkout === true, loaded: true }),
      )
      .catch(() => {
        if (!controller.signal.aborted) setStatus({ portal: false, checkout: false, loaded: true })
      })
    return () => controller.abort()
  }, [path])
  useEffect(() => {
    setConflict(undefined)
    setMember(undefined)
    setError(false)
    if (!user || !db || path === '/poll') return
    let active = true
    let attempts = 0
    let timer: number
    const check = async () => {
      const result = await db.rpc('wp_membership')
      if (!active) return
      if (result.error) {
        setError(true)
        return
      }
      setMember(result.data)
      setSyncing(
        result.data.plan === 'free' &&
          new URLSearchParams(location.search).get('checkout') === 'success',
      )
      if (
        result.data.plan === 'free' &&
        new URLSearchParams(location.search).get('checkout') === 'success' &&
        attempts++ < 5
      )
        timer = window.setTimeout(check, 2500)
    }
    void check()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [db, user?.id, path])
  async function open(key: string, replace?: string) {
    if (!user || !db) return signIn()
    if (busy) return
    setConflict(undefined)
    setBusy(key)
    setError(false)
    try {
      const token = (await db.auth.getSession()).data.session?.access_token
      if (!token) throw Error()
      const res = await fetch('/api/billing/' + (key === 'portal' ? 'portal' : 'checkout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          plan: key,
          replace,
          from: placement(new URLSearchParams(location.search).get('from')),
        }),
      })
      if (res.status === 409 && res.headers.get('content-type')?.includes('application/json')) {
        const pending = await res.json()
        const offer = plans.find((p) => p.key === pending.offer)
        const requested = plans.find((p) => p.key === key)
        if (
          pending.error === 'open_checkout' &&
          offer &&
          requested &&
          typeof pending.replace === 'string'
        ) {
          setConflict({ offer, requested, replace: pending.replace })
          setBusy('')
          return
        }
      }
      if (!res.ok) throw Error()
      const url = new URL((await res.json()).url)
      if (!['https://checkout.stripe.com', 'https://billing.stripe.com'].includes(url.origin))
        throw Error()
      location.assign(url)
    } catch {
      setError(true)
      setBusy('')
    }
  }
  const portal = member?.customer && status.portal && (
    <Button
      disabled={!!busy}
      busy={busy === 'portal' ? tr('Chargement…') : undefined}
      onClick={() => open('portal')}
    >
      {tr('Gérer mon abonnement')}
      <ArrowUpRight />
    </Button>
  )
  const access = (
    <Button variant="primary" onClick={signIn}>
      {tr('Se connecter')}
    </Button>
  )
  const waiting = <PanelLoading label={tr('Chargement du compte…')} />
  if (path === '/poll')
    return (
      <main className="wrap page commerce">
        <Audience key={user?.id} account={account} signIn={signIn} />
      </main>
    )
  if (path === '/workspace')
    return (
      <main className="wrap page commerce">
        <div className="commerceRow">
          <h1>{tr('Mon espace')}</h1>
          <a href={local('/pricing')}>{tr('Offres et tarifs')} ↗</a>
        </div>
        <a className="button" href={local('/studio')}>
          <Clapperboard />
          {tr('Studio de partage')}
          <ArrowRight />
        </a>
        {user && <ListShortcut list={account.list} />}
        {error && <p role="alert">{tr(errorText)}</p>}
        {pending ? (
          waiting
        ) : !user ? (
          studioFocus ? (
            <EmptyState
              kind="key"
              title={tr('Ma clé API')}
              actions={
                <>
                  {access}
                  <a href={local('/api')}>{tr('Tester la console')} ↗</a>
                </>
              }
            >
              {tr(
                'Connecte-toi pour créer ou révoquer ta clé Studio. Les outils gratuits sont accessibles sans clé.',
              )}
              <br />
              <a href={local('/pricing?plan=studio&from=workspace#studio')}>
                {tr('Découvrir Studio')} ↗
              </a>
            </EmptyState>
          ) : (
            <EmptyState kind="votes" title={tr('Lance ton premier vote')} actions={access}>
              {tr('Invite ton audience à noter chaque épisode. La première campagne est gratuite.')}
              <br />
              <a href={local('/pricing?plan=studio&from=workspace#studio')}>
                {tr('Clé API')} · {tr('Découvrir Studio')}
              </a>
            </EmptyState>
          )
        ) : member ? (
          <>
            <div className="commerceRow">
              <h2>Watch Peak {tr(names[member.plan])}</h2>
              {member.until && (
                <p>
                  {tr(member.ending ? 'Fin de l’accès' : 'Prochain renouvellement')} ·{' '}
                  {new Date(member.until).toLocaleDateString(tag)}
                </p>
              )}
              {portal}
            </div>
            {syncing && (
              <p role="status">
                {tr(
                  'Paiement en cours de vérification. Les accès apparaîtront après confirmation de Stripe.',
                )}
              </p>
            )}
            {member.plan === 'studio' ? (
              <Studio key={user.id} account={account} />
            ) : (
              <div id="studio" className="memberStudio">
                <div>
                  <h2>Studio</h2>
                  <p>
                    {tr('Historique, comparaison et analyse')} · {tr('200 000 requêtes par mois')}
                  </p>
                </div>
                <a className="button" href={local('/pricing?plan=studio&from=workspace#studio')}>
                  {tr('Découvrir Studio')}
                  <ArrowRight />
                </a>
              </div>
            )}
            <Workspace key={user.id} member={member} account={account} />
          </>
        ) : (
          !error && waiting
        )}
      </main>
    )
  const price = (amount: number) =>
    new Intl.NumberFormat(tag, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
    }).format(amount / 100)
  const plus = annual ? plans[1] : plans[0]
  const saving = price(plans[0].amount * 12 - plans[1].amount)
  const tiers = ['free', 'plus', 'creator', 'studio'] as const
  const lines = [
    ['Votes, grilles et partage', true, true, true, true],
    ['Bilan personnel', false, true, true, true],
    ['Campagnes de vote', '1', '1', '500', '500'],
    ['Recherche et notes par API et MCP', true, true, true, true],
    ['Historique, comparaison et analyse', false, false, false, true],
  ] as const
  function select(plan: Plan) {
    highlight(plan.tier)
    const query = new URLSearchParams(location.search)
    query.set('plan', plan.tier)
    if (plan.interval === 'year') query.set('cycle', 'year')
    else query.delete('cycle')
    window.history.replaceState(null, '', '/pricing?' + query.toString() + '#' + plan.tier)
    void open(plan.key)
  }
  return (
    <main className="wrap page commerce pricingPage">
      <div className="pricingIntro">
        <h1>{tr('Offres et tarifs')}</h1>
        <p>
          {tr(
            'Explore gratuitement. Choisis une offre pour analyser tes goûts, faire voter ton audience ou créer une application.',
          )}
        </p>
      </div>
      <div className="planShortcuts">
        {(['plus', 'creator', 'studio'] as const).map((t, i) => (
          <a
            key={t}
            href={'#' + t}
            aria-current={focus === t ? 'location' : undefined}
            onClick={() => highlight(t)}
          >
            {tr(['Analyser mes goûts', 'Faire voter mon audience', 'Intégrer l’API ou le MCP'][i])}
            <ArrowRight />
          </a>
        ))}
      </div>
      <section className="planTable" aria-label={tr('Comparer les offres')}>
        {tiers.map((tier, index) => {
          const plan =
            tier === 'free' ? null : tier === 'plus' ? plus : tier === 'creator' ? plans[2] : plans[3]
          const Icon = [Users, ChartNoAxesColumn, Radio, Telescope][index]
          const current = member?.plan === tier
          return (
            <article id={tier} key={tier} data-highlight={tier === focus} className="planColumn">
              <h2>
                <Icon />
                {tr(names[tier])}
              </h2>
              <p>
                {tr(
                  [
                    'Pour découvrir',
                    'Pour suivre tes goûts',
                    'Pour ton audience',
                    'Pour tes applications',
                  ][index],
                )}
              </p>
              <div className="planCost">
                <strong>{price(plan?.amount ?? 0)}</strong>
                {plan && <span>/ {tr(plan.interval === 'year' ? 'an' : 'mois')}</span>}
              </div>
              <div className="planCycle">
                {tier === 'plus' ? (
                  <>
                    <Segmented
                      value={plus.interval}
                      label={tr('Facturation')}
                      options={[
                        ['month', 'Mensuel'],
                        ['year', 'Annuel'],
                      ]}
                      onChange={(v) => {
                        setAnnual(v === 'year')
                        highlight('plus')
                      }}
                    />
                    <small aria-live="polite">
                      {annual ? price(Math.round(plus.amount / 12)) + ' / ' + tr('mois') + ' · ' : ''}
                      {tr('Économie annuelle')} · {saving}
                    </small>
                  </>
                ) : (
                  <small>
                    {tr(
                      ['Sans carte bancaire', '', 'Jusqu’à 500 campagnes', '200 000 requêtes par mois'][
                        index
                      ],
                    )}
                  </small>
                )}
              </div>
              {current ? (
                <span className="button activePlan">
                  <Check />
                  {tr('Offre actuelle')}
                </span>
              ) : !plan ? (
                <a className="button" href={local('/explore/series')}>
                  {tr('Explorer')}
                </a>
              ) : member && member.plan !== 'free' ? (
                status.portal && member.customer ? (
                  <Button onClick={() => open('portal')} disabled={!!busy}>
                    {tr('Gérer mon abonnement')}
                  </Button>
                ) : (
                  <a className="button" href={local('/workspace')}>
                    {tr('Mon espace')}
                  </a>
                )
              ) : !status.loaded || status.checkout ? (
                <Button
                  variant={tier === focus ? 'primary' : 'secondary'}
                  disabled={!status.loaded || pending || !!busy || (!!user && !member)}
                  busy={!status.loaded || busy === plan.key ? tr('Chargement…') : undefined}
                  onClick={() => select(plan)}
                >
                  {tr('Choisir')} {names[tier]} <ArrowRight />
                </Button>
              ) : tier === 'plus' ? (
                <Button
                  variant={tier === focus ? 'primary' : 'secondary'}
                  onClick={() => showPreview(true)}
                >
                  {tr('Essayer le bilan')}
                  <ArrowRight />
                </Button>
              ) : (
                <a
                  className="button"
                  data-variant={tier === focus ? 'primary' : 'secondary'}
                  href={local(tier === 'studio' ? '/api#analyze_ratings' : '/workspace')}
                >
                  {tr(tier === 'studio' ? 'Tester la console' : 'Essayer gratuitement')}
                  <ArrowRight />
                </a>
              )}
              <ul>
                {capabilities[tier].map((text) => (
                  <li key={text}>
                    <Check />
                    {tr(text)}
                  </li>
                ))}
              </ul>
              {tier === 'plus' && status.checkout && (
                <button className="tryReport" onClick={() => showPreview(true)}>
                  {tr('Essayer le bilan')} <ArrowUpRight />
                </button>
              )}
              {tier === 'studio' && status.checkout && (
                <a href={local('/api#analyze_ratings')}>
                  {tr('Tester la console')} <ArrowUpRight />
                </a>
              )}
            </article>
          )
        })}
      </section>
      {preview && (
        <Modal close={() => showPreview(false)} label={tr('Bilan personnel')} focusInput={false}>
          <PlusExample />
          {status.checkout && (!user || member?.plan === 'free') ? (
            <Button
              variant="primary"
              disabled={pending || !!busy}
              onClick={() => {
                showPreview(false)
                select(plus)
              }}
            >
              {tr('Choisir')} Plus · {price(plus.amount)} / {tr(annual ? 'an' : 'mois')} <ArrowRight />
            </Button>
          ) : (
            <a className="button" href={local('/explore/series')}>
              {tr('Explorer')} <ArrowRight />
            </a>
          )}
        </Modal>
      )}
      {error && (
        <p
          role="alert"
          ref={(el) => {
            el?.scrollIntoView({ block: 'center' })
          }}
        >
          {tr(errorText)}
        </p>
      )}
      {conflict && (
        <div
          className="commercePanel"
          role="alert"
          ref={(el) => {
            el?.scrollIntoView({ block: 'center' })
          }}
        >
          <p>
            {tr('Tu as déjà ouvert un paiement. Changer d’offre fermera le précédent sans le débiter.')}
          </p>
          <div className="commerceRow">
            <Button onClick={() => open(conflict.offer.key)}>
              {tr('Reprendre')} {names[conflict.offer.tier]} · {price(conflict.offer.amount)} /{' '}
              {tr(conflict.offer.interval === 'year' ? 'an' : 'mois')}
            </Button>
            <Button variant="primary" onClick={() => open(conflict.requested.key, conflict.replace)}>
              {tr('Choisir')} {names[conflict.requested.tier]} · {price(conflict.requested.amount)} /{' '}
              {tr(conflict.requested.interval === 'year' ? 'an' : 'mois')}
            </Button>
            <Button variant="ghost" onClick={() => setConflict(undefined)}>
              {tr('Annuler')}
            </Button>
          </div>
        </div>
      )}
      <div className="billingNote">
        <LockKeyhole />
        <span>
          {tr(
            status.loaded && !status.checkout
              ? 'Les souscriptions sont temporairement indisponibles. Tu peux essayer les fonctionnalités gratuites.'
              : 'Prix TTC en euros. Renouvellement automatique, résiliation en fin de période depuis ton espace.',
          )}
        </span>
        {portal}
      </div>
      <section className="planComparison" id="comparison">
        <h2>{tr('Comparer les offres')}</h2>
        <div tabIndex={0} role="region" aria-label={tr('Comparer les offres')}>
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('Fonctionnalités')}</th>
                {tiers.map((t) => (
                  <th key={t} scope="col">
                    {tr(names[t])}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(([label, ...cells]) => (
                <tr key={label}>
                  <th scope="row">{tr(label)}</th>
                  {cells.map((v, i) => (
                    <td key={i}>
                      {v === true ? (
                        <>
                          <Check aria-hidden="true" />
                          <span className="sr-only">{tr('Inclus')}</span>
                        </>
                      ) : v === false ? (
                        '—'
                      ) : (
                        v
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="planFaq">
        <h2>{tr('Questions fréquentes')}</h2>
        <div>
          {[
            [
              'Que puis-je tester gratuitement ?',
              'Votes, partage, export de tes notes et première campagne inclus.',
            ],
            [
              'Les notes IMDb sont-elles dans l’API ?',
              'Oui. Avec audience_ratings, sélectionne IMDb pour consulter les notes disponibles par titre et par épisode. Le fichier IMDb est actualisé chaque jour.',
            ],
            [
              'Comment fonctionne le quota Studio ?',
              'Le quota Studio est partagé entre REST et MCP. Il repart à zéro le premier jour du mois en UTC.',
            ],
            [
              'Comment arrêter mon abonnement ?',
              'Gère ton abonnement depuis ton espace. Ton accès continue jusqu’à la fin de la période payée.',
            ],
          ].map(([question, answer]) => (
            <details key={question}>
              <summary>
                {tr(question)}
                <ChevronDown />
              </summary>
              <p>{tr(answer)}</p>
            </details>
          ))}
        </div>
      </div>
      <div className="commerceRow">
        <a href={local('/api')}>{tr('API et MCP')} ↗</a>
        <RepositoryLink />
      </div>
    </main>
  )
}

function Workspace({ account, member }: { account: Props['account']; member: Membership }) {
  const { tr, local } = useLocale()
  const db = account.db!
  const [items, setItems] = useState<Poll[]>()
  const [caption, setCaption] = useState('')
  const [media, setMedia] = useState(series[0].id)
  const [seasons, setSeasons] = useState<Record<string, number>>()
  const [season, setSeason] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const allowed = items && (items.length === 0 || ['creator', 'studio'].includes(member.plan))
  useEffect(() => {
    let active = true
    void db
      .from('wp_polls')
      .select('id,title_id,label,season,closed')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (active) error ? setError(true) : setItems(data as Poll[])
      })
    return () => {
      active = false
    }
  }, [db])
  useEffect(() => {
    if (!allowed) return
    const controller = new AbortController()
    setSeasons(undefined)
    setSeason('')
    void fetch('/ui/title/' + media, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
    })
      .then((r) => r.json())
      .then((title: Title) => {
        if (controller.signal.aborted) return
        const values: Record<string, number> = {}
        for (const ep of title.episodes)
          if (ep.s > 0 && ep.s <= 500 && ep.e > 0) values[ep.s] = Math.max(values[ep.s] ?? 0, ep.e)
        for (const s of Object.keys(values)) if (values[s] > 1000) delete values[s]
        setSeasons(values)
        setSeason(Object.keys(values)[0] ?? '')
      })
      .catch(() => {
        if (!controller.signal.aborted) setSeasons({})
      })
    return () => controller.abort()
  }, [allowed, media])
  async function create() {
    if (!seasons?.[season] || !caption.trim()) return
    setBusy(true)
    setError(false)
    const { data, error } = await db.rpc('wp_create_poll', {
      media,
      caption: caption.trim(),
      season_number: Number(season),
      episode_count: seasons[season],
    })
    if (error || !data) {
      setError(true)
      setBusy(false)
      return
    }
    location.assign(local('/poll?id=' + data))
  }
  return (
    <>
      {error && <p role="alert">{tr(errorText)}</p>}
      <section className="commercePanel">
        <h2>{tr('Mes campagnes')}</h2>
        <p>
          {tr(
            'Les résultats sont visibles avec le lien. Ces votes restent séparés de la note publique.',
          )}
        </p>
        {!items && !error && <PanelLoading label={tr('Chargement…')} />}
        {items?.map((p) => (
          <a key={p.id} className="pollLink" href={local('/poll?id=' + p.id)}>
            <b>{p.label}</b>
            <span>
              {titleName(p.title_id)} · S{p.season} {p.closed ? '· ' + tr('Terminé') : ''} ↗
            </span>
          </a>
        ))}
        {allowed ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void create()
            }}
          >
            <Field
              label={tr('Question')}
              value={caption}
              required
              maxLength={72}
              placeholder={tr('Quel est le meilleur épisode ?')}
              onChange={(e) => setCaption(e.target.value)}
            />
            <div className="commerceRow">
              <Choice
                label={tr('Série')}
                value={media}
                options={series.map((x) => x.id)}
                onChange={(v) => {
                  if (media === v) return
                  setSeasons(undefined)
                  setSeason('')
                  setMedia(v)
                }}
                renderOption={titleName}
              />
              {!seasons ? (
                <Button className="seasonLoading" busy={tr('Chargement…')}>
                  {tr('Saison')}
                </Button>
              ) : season ? (
                <Choice
                  label={tr('Saison')}
                  value={season}
                  options={Object.keys(seasons)}
                  renderOption={(s) => tr('Saison') + ' ' + s}
                  onChange={setSeason}
                />
              ) : (
                <p>{tr('Épisodes indisponibles')}</p>
              )}
              <Button
                variant="primary"
                type="submit"
                disabled={!caption.trim() || !season}
                busy={busy ? tr('Chargement…') : undefined}
              >
                {tr('Créer la campagne')}
              </Button>
            </div>
          </form>
        ) : (
          items && (
            <a href={local('/pricing?plan=creator&from=campaigns#creator')}>
              {tr('Plus de campagnes avec Creator')} ↗
            </a>
          )
        )}
      </section>
      <Personal account={account} member={member} />
    </>
  )
}
function RatingReport({ scores }: { scores: number[] }) {
  const { tr, tag } = useLocale()
  const { avg, median, deviation } = measures(scores)
  const counts = Array<number>(10).fill(0)
  // Bucket by nearest whole grade. Statistics and CSV retain every tenth.
  for (const score of scores) counts[Math.max(1, Math.round(score)) - 1]++
  const largest = Math.max(1, ...counts)
  const number = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 })
  return (
    <>
      <div className="reportFigures" aria-live="polite">
        {[
          ['Moyenne', avg],
          ['Médiane', median],
          ['Écart-type', deviation],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{tr(String(label))}</small>
            <strong>{typeof value === 'number' ? number.format(value) : '–'}</strong>
          </div>
        ))}
      </div>
      <h3>
        {tr('Répartition de tes notes')} · {scores.length}
      </h3>
      <div className="scoreBars">
        {counts.map((count, i) => (
          <div key={i}>
            <small>{count || '–'}</small>
            <div
              style={{
                height: Math.max(3, (count / largest) * 85),
                background: count ? band(i + 1)?.[3] : 'var(--edge)',
              }}
            />
            <b>{i + 1}</b>
          </div>
        ))}
      </div>
    </>
  )
}
function PlusExample() {
  const { tr } = useLocale()
  const [scores, edit] = useState([9, 8, 7])
  return (
    <>
      <h2>
        <ChartNoAxesColumn /> {tr('Bilan personnel')} · Plus
      </h2>
      <p>{tr('Modifie ces trois notes d’exemple. Elles ne seront ni publiées ni enregistrées.')}</p>
      <div className="reportExample">
        {['Breaking Bad', 'Interstellar', 'Elden Ring'].map((title, i) => (
          <label key={title}>
            <span>{title}</span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              aria-label={title}
              value={scores[i]}
              onChange={(e) => edit(scores.map((v, j) => (j === i ? Number(e.target.value) : v)))}
            />
            <b>{scores[i]}/10</b>
          </label>
        ))}
      </div>
      <RatingReport scores={scores} />
    </>
  )
}

function Personal({ account, member }: { account: Props['account']; member: Membership }) {
  const { tr, local } = useLocale()
  const [rows, setRows] =
    useState<{ title_id: string; season: number; episode: number; score: number }[]>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    async function load() {
      const all = []
      for (let i = 0; active; i += 500) {
        const { data, error } = await account
          .db!.from('wp_votes')
          .select('title_id,season,episode,score')
          .order('title_id')
          .order('season')
          .order('episode')
          .range(i, i + 499)
        if (error) {
          if (active) setError(true)
          return
        }
        all.push(...data)
        if (data.length < 500) break
      }
      if (active) setRows(all)
    }
    void load()
    return () => {
      active = false
    }
  }, [account.db])
  const groups = Object.groupBy(rows ?? [], (x) => x.title_id)
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          [
            'title_id,season,episode,score',
            ...rows!.map((v) => [v.title_id, v.season, v.episode, v.score].join(',')),
          ].join('\n'),
        ],
        { type: 'text/csv' },
      ),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'watchpeak.csv'
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <section className="commercePanel">
      <div className="commerceRow">
        <h2>{tr('Mes notes')}</h2>
        <Button disabled={!rows?.length} onClick={download}>
          <Download />
          CSV
        </Button>
      </div>
      {error ? (
        <p role="alert">{tr(errorText)}</p>
      ) : !rows ? (
        <PanelLoading label={tr('Chargement…')} />
      ) : !rows.length ? (
        <a href={local('/')}>{tr('Explorer')} ↗</a>
      ) : member.plan !== 'free' ? (
        <>
          <RatingReport scores={rows.map((row) => row.score)} />
          <h3>{tr('Moyennes par titre')}</h3>
          {Object.entries(groups).map(([id, list]) => (
            <a key={id} href={local(titlePath({ id }))} className="pollLink">
              {titleName(id)} <b>{scoreText(mean(list!.map((v) => v.score)))}/10</b>
            </a>
          ))}
        </>
      ) : (
        <p>
          {rows.length} · {tr('Mes notes')} ·{' '}
          <a href={local('/pricing?plan=plus&from=ratings#plus')}>{tr('Bilan personnel')} · Plus ↗</a>
        </p>
      )}
    </section>
  )
}
function Studio({ account }: { account: Props['account'] }) {
  const { tr, local } = useLocale()
  const [token, setToken] = useState('')
  const [confirm, ask] = useState<'new' | 'revoke' | ''>('')
  const [revoked, mark] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const hex = (v: Uint8Array) => Array.from(v, (x) => x.toString(16).padStart(2, '0')).join('')
  async function update(create: boolean) {
    setBusy(true)
    setError(false)
    try {
      const next = create ? 'wp_' + hex(crypto.getRandomValues(new Uint8Array(32))) : ''
      const digest = create
        ? hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(next))))
        : null
      await account.db!.rpc('wp_set_key', { digest }).throwOnError()
      setToken(next)
      ask('')
      mark(!create)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section id="studio" className="commercePanel">
      <h2>
        <LockKeyhole /> Studio
      </h2>
      <p>
        {tr('200 000 requêtes par mois')} ·{' '}
        {tr(
          'Le quota Studio est partagé entre REST et MCP. Il repart à zéro le premier jour du mois en UTC.',
        )}
      </p>
      <p>{tr('La nouvelle clé remplace la précédente. Copie-la avant de quitter cette page.')}</p>
      {token && (
        <Field
          autoComplete="off"
          label={tr('Clé API')}
          type="password"
          action={<CopyText value={token} />}
          readOnly
          value={token}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="commerceRow">
        {confirm ? (
          <>
            <span>{tr('La clé actuelle cessera de fonctionner immédiatement.')}</span>
            <Button variant="danger" disabled={busy} onClick={() => update(confirm === 'new')}>
              {tr(confirm === 'new' ? 'Nouvelle clé' : 'Révoquer la clé')}
            </Button>
            <Button disabled={busy} onClick={() => ask('')}>
              {tr('Annuler')}
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={() => ask('new')}>
              {tr('Nouvelle clé')}
            </Button>
            <Button disabled={busy} variant="danger" onClick={() => ask('revoke')}>
              {tr('Révoquer la clé')}
            </Button>
          </>
        )}
        {revoked && <span role="status">{tr('Clé révoquée')}</span>}
        <a href={local('/api')}>{tr('API et MCP')} ↗</a>
      </div>
      {error && <p role="alert">{tr(errorText)}</p>}
    </section>
  )
}

function Audience({ account: { db, user, pending }, signIn }: Props) {
  const { tr, local } = useLocale()
  const [poll, setPoll] = useState<Poll>()
  const [error, setError] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [copied, setCopied] = useState(false)
  const [ep, setEp] = useState(1)
  const [busy, setBusy] = useState(false)
  const [version, refresh] = useState(0)
  useEffect(() => {
    if (pending) return
    const id = new URLSearchParams(location.search).get('id')
    if (!db || !id || !pollId.test(id)) {
      setUnavailable(true)
      return
    }
    let active = true
    let timer: number
    async function load() {
      const { data, error } = await db!.rpc('wp_poll', { poll: id })
      if (!active) return
      if (error || !data) {
        setUnavailable(true)
        return
      }
      setUnavailable(false)
      setPoll(data)
      if (!data.closed) timer = window.setTimeout(load, 15000)
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [db, pending, version])
  if (unavailable)
    return (
      <EmptyState
        kind="offline"
        title={tr('Vote indisponible')}
        actions={<Button onClick={() => refresh((v) => v + 1)}>{tr('Réessayer')}</Button>}
      >
        {tr('Vérifie le lien de la campagne.')}
      </EmptyState>
    )
  if (!poll) return <PanelLoading label={tr('Chargement…')} />
  const current = poll
  const mine = poll.scores[ep]?.mine
  async function change(value: number | null) {
    setBusy(true)
    setError(false)
    const { error } =
      value === null
        ? await db!.from('wp_polls').update({ closed: !current.closed }).eq('id', current.id)
        : await db!.rpc('wp_poll_vote', { poll: current.id, ep, vote: value })
    setError(!!error)
    setBusy(false)
    refresh((v) => v + 1)
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(location.origin + local('/poll?id=' + current.id))
      setCopied(true)
      setError(false)
    } catch {
      setError(true)
    }
  }
  async function exportGrid() {
    await document.fonts.ready
    const columns = Math.min(12, current.episodes)
    const side = 82
    const pitch = side + 9
    const rowPitch = pitch + 32
    const { radius, valueSize } = tileDimensions(side)
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 285 + Math.ceil(current.episodes / columns) * rowPitch
    const c = canvas.getContext('2d')!
    c.fillStyle = '#0d0e15'
    c.fillRect(0, 0, 1200, canvas.height)
    c.fillStyle = '#b3a2ff'
    c.font = '750 30px "Peak Display", Figtree, sans-serif'
    c.fillText(
      'Watch Peak   /   ' + titleName(current.title_id) + '   ·   S' + current.season,
      55,
      66,
      1080,
    )
    c.font = '800 48px "Peak Display", Figtree, sans-serif'
    c.fillStyle = 'white'
    c.fillText(current.label, 55, 145, 1080)
    c.textAlign = 'center'
    const left = (canvas.width - (columns - 1) * pitch - side) / 2
    for (let i = 0; i < current.episodes; i++) {
      const x = left + (i % columns) * pitch,
        y = 210 + Math.floor(i / columns) * rowPitch
      const score = current.scores[i + 1]?.mean
      const { level, fill, ink } = ratingTone(score)
      c.fillStyle = '#b6bdcc'
      c.font = '20px Figtree, sans-serif'
      c.fillText('E' + (i + 1), x + side / 2, y - 10)
      c.fillStyle = fill
      c.beginPath()
      c.roundRect(x, y, side, side, radius)
      c.fill()
      c.strokeStyle = level ? '#ffffff33' : '#919ab580'
      c.lineWidth = 2
      c.setLineDash(level ? [] : [5, 5])
      c.stroke()
      c.fillStyle = ink
      c.font = '750 ' + valueSize + 'px "Peak Display", Figtree, sans-serif'
      c.fillText(scoreText(score), x + side / 2, y + side / 2 + valueSize * 0.35)
    }
    c.textAlign = 'left'
    c.fillStyle = '#b6bdcc'
    c.font = '24px Figtree, sans-serif'
    c.fillText(
      current.voters + ' ' + tr('participants') + '   ·   ' + location.host,
      55,
      canvas.height - 42,
    )
    canvas.toBlob((b) => {
      if (!b) {
        setError(true)
        return
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(b)
      a.download = 'watchpeak-' + current.id + '.png'
      a.click()
      URL.revokeObjectURL(a.href)
    })
  }
  return (
    <>
      <div className="commerceRow">
        <a href={local(titlePath({ id: poll.title_id }))}>
          {titleName(poll.title_id)} · {tr('Saison')} {poll.season}
        </a>
        <Button onClick={share}>
          <Copy />
          {tr(copied ? 'Lien copié' : 'Copier le lien')}
        </Button>
      </div>
      <h1>{poll.label}</h1>
      <div className="commerceRow">
        <p>
          {poll.voters} {tr('participants')} · {tr('Vote de la communauté')}
        </p>
        {poll.owner && (
          <>
            <Button onClick={exportGrid}>
              <Download />
              PNG
            </Button>
            <Button disabled={busy} onClick={() => change(null)}>
              {tr(poll.closed ? 'Rouvrir le vote' : 'Clore le vote')}
            </Button>
          </>
        )}
      </div>
      <section className="commercePanel">
        <div className="pollGrid">
          {Array.from({ length: poll.episodes }, (_, i) => {
            const score = poll.scores[i + 1]
            return (
              <label key={i}>
                <small aria-hidden="true">E{i + 1}</small>
                <RatingButton
                  value={score?.mean}
                  aria-label={
                    tr('Épisode') +
                    ' ' +
                    (i + 1) +
                    ' · ' +
                    (score?.mean == null ? tr('Sans note') : scoreText(score.mean))
                  }
                  aria-pressed={ep === i + 1}
                  onClick={() => setEp(i + 1)}
                />
              </label>
            )
          })}
        </div>
        <p>
          {tr('Épisode')} {ep} · {poll.scores[ep]?.count ?? 0} {tr('votes')}
        </p>
        {poll.closed ? (
          <h2>{tr('Terminé')}</h2>
        ) : !user ? (
          <Button variant="primary" onClick={signIn}>
            {tr('Se connecter')}
          </Button>
        ) : (
          <>
            <h2>{tr('Ta note sur 10')}</h2>
            <RatingChoices value={mine} disabled={busy} onSelect={change} />
            {mine && (
              <Button variant="ghost" disabled={busy} onClick={() => change(0)}>
                {tr('Retirer')}
              </Button>
            )}
          </>
        )}
        {error && <p role="alert">{tr(errorText)}</p>}
        <p>
          {tr(
            'Les résultats sont visibles avec le lien. Ces votes restent séparés de la note publique.',
          )}
        </p>
      </section>
    </>
  )
}

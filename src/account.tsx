import { refreshMs } from '../shared/freshness.ts'
import { readScores } from '../shared/community.ts'
import { VoteCount } from './ui/VoteCount.tsx'
import { useLocale } from './Locale.tsx'
import { returnPathAfterLogin } from '../shared/auth.ts'
import type { PageData } from '../shared/pages.ts'
import { loadApple, prepareApple } from './apple.ts'
import { Source } from './ui/Source.tsx'
import { episodeSourceUrl } from '../shared/providerLinks.ts'
import { useEffect, useState } from 'react'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import {
  type Community,
  type Episode,
  type UserVotes,
  keyOf,
  scoreSources,
  episodeVotes,
  scoreText,
  type Title,
} from '../shared/model.ts'
import { discussionHash } from '../shared/social.ts'
import { usePortrait } from './usePortrait.ts'
import { Avatar } from './ui/Avatar.tsx'
import { useWatchlist } from './useWatchlist.ts'
import { ListShortcut } from './WatchlistPage.tsx'
import {
  ArrowUpRight,
  Download,
  MessageCircle,
  UserRound,
  Mail,
  LockKeyhole,
  Star,
  Trash2,
  LogOut,
  Pencil,
  Minus,
  Plus,
} from 'lucide-react'

import { Button, Field, IconButton, Loader, Segmented } from './ui/components.tsx'
import { Artwork, EmptyState } from './ui/feedback.tsx'
export function useAccount(page: PageData, id: string, revision: number, listDialog: boolean) {
  const { config, origin } = page
  const [db, setDb] = useState<SupabaseClient>()
  const [recovery, setRecovery] = useState(false)
  const [authIssue, setAuthIssue] = useState(false)
  const [ready, setReady] = useState(false)
  const [votesPending, setVotesPending] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [votes, setVotes] = useState<UserVotes>({})
  const [privateVotes, setPrivateVotes] = useState(new Set<string>())
  const [snapshot, setSnapshot] = useState({
    rows: page.community ?? [],
    at: page.communityAt ?? 0,
  })
  const [communityError, setCommunityError] = useState(false)
  const [voteError, setVoteError] = useState(false)
  useEffect(() => {
    if (!config) return
    const callback = location.pathname === '/auth/callback'
    const params = new URLSearchParams(location.search)
    const token_hash = callback ? params.get('token_hash') : null
    const reset =
      callback &&
      (params.get('type') === 'recovery' ||
        new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery')
    const invalid = callback && (params.has('error') || location.hash.includes('error='))
    if (token_hash || invalid) history.replaceState(null, '', location.pathname)
    const client = createClient(config.url, config.key, {
      auth: { detectSessionInUrl: callback && !token_hash && !invalid },
    })
    if (callback) setAuthIssue(invalid)
    if (token_hash) {
      void client.auth
        .verifyOtp({ token_hash, type: reset ? 'recovery' : 'email' })
        .then(({ error }) => {
          setAuthIssue(!!error)
          setRecovery(!error && reset)
          setReady(true)
        })
        .catch(() => {
          setAuthIssue(true)
          setReady(true)
        })
    }
    setDb(client)
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (_event === 'PASSWORD_RECOVERY' || (reset && session && _event === 'INITIAL_SESSION'))
        setRecovery(true)
      if (_event === 'SIGNED_OUT') setRecovery(false)
      if (!token_hash) setReady(true)
    })
    return () => {
      data.subscription.unsubscribe()
    }
  }, [config])
  useEffect(() => {
    // An empty SSR result is a successful observation as well.
    if (!config || !id || (revision === 0 && page.community !== undefined)) return
    // External ratings refresh faster than community aggregates.
    if (snapshot.at && Date.now() >= snapshot.at && Date.now() - snapshot.at < refreshMs) return
    const cancel = new AbortController()
    async function readCommunity() {
      try {
        const response = await fetch('/ui/votes/' + id, {
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) throw Error()
        const rows: Community[] = await response.json()
        const at = Number(response.headers.get('X-Observed-At')) || Date.now()
        if (cancel.signal.aborted) return
        setSnapshot((prev) => (prev.at > at ? prev : { rows, at }))
        setCommunityError(false)
      } catch {
        if (!cancel.signal.aborted) setCommunityError(true)
      }
    }
    void readCommunity()
    return () => cancel.abort()
  }, [id, config, revision, page.community, snapshot.at])
  const userId = user?.id
  useEffect(() => {
    setVotes({})
    setPrivateVotes(new Set())
    setVoteError(false)
    setVotesPending(!!db && !!userId && !!id)
    if (!db || !id || !userId) return
    const cancel = new AbortController()
    db.from('wp_votes')
      .select('season,episode,score,is_private')
      .eq('title_id', id)
      .eq('user_id', userId)
      .abortSignal(AbortSignal.any([cancel.signal, AbortSignal.timeout(8000)]))
      .then(({ data, error }) => {
        if (cancel.signal.aborted) return
        setVotesPending(false)
        if (error) setVoteError(true)
        if (data) {
          setVotes(Object.fromEntries(data.map((row) => [row.season + 'x' + row.episode, row.score])))
          setPrivateVotes(
            new Set(data.filter((row) => row.is_private).map((row) => row.season + 'x' + row.episode)),
          )
        }
      })
    return () => cancel.abort()
  }, [id, userId, db])
  async function vote(ep: Episode | null, score: number) {
    if (!db || !user) throw Error('Connexion requise')
    const row = { title_id: id, season: ep?.s ?? 0, episode: ep?.e ?? 0, user_id: user.id }
    const key = ep ? keyOf(ep) : '0x0'
    const { error } = score
      ? await db
          .from('wp_votes')
          .upsert({ ...row, score, ...(privateVotes.has(key) ? { is_private: true } : {}) })
      : await db.from('wp_votes').delete().match(row)
    if (error) throw error
    setVotes((prev) => {
      const next = { ...prev }
      if (score) next[key] = score
      else delete next[key]
      return next
    })
    // Only the voter asks for a fresh aggregate after a successful write.
    const at = Date.now()
    void readScores(db, id, AbortSignal.timeout(8000))
      .then((data) => {
        setCommunityError(false)
        setSnapshot((prev) => (prev.at > at ? prev : { rows: data, at }))
      })
      .catch(() => setCommunityError(true))
  }
  const identity = usePortrait(db, userId)
  const list = useWatchlist(db, userId, !config || ready, page.path, listDialog)
  return {
    ...identity,
    list,
    redirectTo: origin + '/auth/callback',
    appleServiceId: config?.appleServiceId,
    recovery,
    finishRecovery: () => setRecovery(false),
    authIssue,
    config,
    origin,
    authPending: !!config && !ready,
    pending: (!!config && !ready) || votesPending,
    db,
    user,
    votes,
    privateVotes,
    community: snapshot.rows,
    updatedAt: snapshot.at,
    error: voteError || communityError,
    vote,
  }
}
function profileName(user: User) {
  const metadata = user.user_metadata
  for (const name of [
    metadata?.watchpeak_name,
    metadata?.full_name,
    metadata?.name,
    user.email?.split('@')[0],
  ]) {
    if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 40).toWellFormed()
  }
  return 'Watch Peak'
}
export function profileInitial(user: User) {
  return Array.from(profileName(user))[0].toUpperCase()
}
type AccountProps = { account: ReturnType<typeof useAccount>; close: () => void }

type Provider = 'apple' | 'google'
function ArchiveDownload({ db, owner }: { db: SupabaseClient; owner: string }) {
  const { tr } = useLocale()
  const [present, setPresent] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(() => {
    const c = new AbortController()
    void db
      .from('wp_vote_archive')
      .select('rating')
      .eq('user_id', owner)
      .limit(1)
      .abortSignal(c.signal)
      .then(({ data }) => {
        if (!c.signal.aborted) setPresent(!!data?.length)
      })
    return () => c.abort()
  }, [db, owner])
  if (!present) return null
  async function download() {
    setState('busy')
    try {
      const fields =
        'media_type,tmdb_tv_id,season_number,episode_number,movie_id,rating,updated_at,reason' as const
      const lines: string[] = [fields]
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await db
          .from('wp_vote_archive')
          .select(fields)
          .eq('user_id', owner)
          .order('media_type')
          .order('tmdb_tv_id')
          .order('season_number')
          .order('episode_number')
          .order('movie_id')
          .range(offset, offset + 499)
        if (error) throw error
        for (const row of data)
          lines.push(
            [
              row.media_type,
              row.tmdb_tv_id,
              row.season_number,
              row.episode_number,
              row.movie_id,
              row.rating,
              row.updated_at,
              row.reason,
            ].join(','),
          )
        if (data.length < 500) break
      }
      const a = document.createElement('a')
      a.download = 'watchpeak-archive.csv'
      a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }))
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <Button variant="ghost" busy={state === 'busy' ? tr('Chargement…') : undefined} onClick={download}>
        <Download />
        {tr('Notes archivées')} · CSV
      </Button>
      {state === 'failed' && <p role="alert">{tr('Export impossible. Réessaie.')}</p>}
    </>
  )
}
export function Account({ account, close }: AccountProps) {
  const { tr, local, locale } = useLocale()

  const { user, db, authPending: pending, recovery, config, origin, redirectTo } = account
  const [providers, setProviders] = useState<Provider[]>([])
  useEffect(() => {
    if (!config || user || recovery) return
    const providersController = new AbortController()
    async function readProviders() {
      try {
        const r = await fetch(config!.url + '/auth/v1/settings', {
          headers: { apikey: config!.key },
          cache: 'no-store',
          signal: AbortSignal.any([providersController.signal, AbortSignal.timeout(6000)]),
        })
        if (!r.ok) return
        const data = await r.json()
        if (!providersController.signal.aborted)
          setProviders(
            (['google', 'apple'] as const).filter(
              (k) =>
                data.external?.[k] === true &&
                (k !== 'apple' || !config?.appleServiceId || location.origin === origin),
            ),
          )
      } catch {
        /* Keep the email form available during a provider outage. */
      }
    }
    void readProviders()
    window.addEventListener('online', readProviders)
    return () => {
      providersController.abort()
      window.removeEventListener('online', readProviders)
    }
  }, [config, origin, user, recovery])
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [sent, setSent] = useState(false)
  const [mode, setMode] = useState<'link' | 'password' | 'forgot'>('link')
  const [socialError, setSocialError] = useState('')
  const [appleAttempt, retryApple] = useState(0)
  const [apple, setApple] = useState<Awaited<ReturnType<typeof prepareApple>> | 'failed'>()
  const appleId =
    !user && !recovery && !sent && mode !== 'forgot' && providers.includes('apple')
      ? account.appleServiceId
      : undefined
  useEffect(() => {
    setApple(undefined)
    if (!appleId) return
    let active = true
    loadApple(locale)
      .then((auth) => prepareApple(auth, appleId, location.origin))
      .then((start) => {
        if (active) setApple(() => start)
      })
      .catch(() => {
        if (active) setApple('failed')
      })
    return () => {
      active = false
    }
  }, [appleId, appleAttempt, locale])
  function switchTo(next: typeof mode) {
    setMode(next)
    setPassword('')
    setSent(false)
    setMessage('')
    setSocialError('')
  }
  async function submit(action: 'email' | Provider | 'logout') {
    if (!db || busy) return
    if (
      action !== 'logout' &&
      !(action === 'apple' && appleId) &&
      !recovery &&
      (action !== 'email' || mode !== 'password') &&
      location.pathname !== '/auth/callback'
    ) {
      try {
        sessionStorage.setItem(
          'wp.origin',
          returnPathAfterLogin(location.pathname + location.search + location.hash),
        )
      } catch {}
    }
    setBusy(action)
    setMessage('')
    setSocialError('')
    try {
      if (action === 'logout') {
        const { error } = await db.auth.signOut({ scope: 'local' })
        if (error) throw error
        close()
      } else if (action === 'apple' && appleId) {
        if (typeof apple !== 'function') return
        const { error } = await db.auth.signInWithIdToken(await apple())
        if (error) throw error
        close()
      } else if (action !== 'email') {
        const { error } = await db.auth.signInWithOAuth({ provider: action, options: { redirectTo } })
        if (error) throw error
      } else if (recovery) {
        const { error } = await db.auth.updateUser({ password })
        if (error) throw error
        account.finishRecovery()
        close()
      } else if (mode === 'password') {
        const { error } = await db.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
        close()
      } else {
        const { error } =
          mode === 'forgot'
            ? await db.auth.resetPasswordForEmail(email.trim(), { redirectTo })
            : await db.auth.signInWithOtp({
                email: email.trim(),
                options: { emailRedirectTo: redirectTo, data: { watch_peak_email_language: locale } },
              })
        if (error) throw error
        setSent(true)
      }
    } catch (error) {
      if (action === 'apple' || action === 'google') {
        if (
          action === 'apple' &&
          appleId &&
          (error as { error?: string })?.error === 'popup_closed_by_user'
        )
          return
        setSocialError(tr('Impossible de continuer. Réessaie dans une minute.'))
        return
      }
      setMessage(
        action === 'logout'
          ? tr('Déconnexion impossible. Réessaie.')
          : recovery
            ? tr('Impossible de modifier ce mot de passe. Essaie un mot de passe différent.')
            : mode === 'password'
              ? tr('Connexion impossible. Vérifie ton adresse et ton mot de passe.')
              : tr('Impossible de continuer. Réessaie dans une minute.'),
      )
    } finally {
      if (action === 'apple' && appleId) retryApple((n) => n + 1)
      setBusy('')
    }
  }
  async function saveName() {
    const next = name.trim()
    if (!next || busy || !db || !user) return
    setBusy('name')
    setMessage('')
    try {
      const { error } = await db.auth.updateUser({ data: { watchpeak_name: next } })
      if (error) throw error
      setEditing(false)
    } catch {
      setMessage(tr('Impossible de modifier ton nom. Réessaie.'))
    } finally {
      setBusy('')
    }
  }
  if (pending) return <Loader label={tr('Chargement du compte…')} />
  if (!db)
    return (
      <EmptyState compact kind="offline" title={tr('Connexion indisponible')}>
        {tr('Tu peux continuer à explorer les notes et enregistrer des favoris sur cet appareil.')}
      </EmptyState>
    )
  if (user && !recovery)
    return (
      <>
        <h2>{tr('Mon compte')}</h2>
        <div className="profileIdentity">
          <a
            className="profileAvatar"
            href={local('/profile#avatar')}
            onClick={close}
            aria-label={tr('Changer mon avatar')}
            title={tr('Changer mon avatar')}
          >
            <Avatar person={account.portrait ?? { handle: profileInitial(user), tint: 0 }} />
            <Pencil aria-hidden="true" />
          </a>
          <div className="profileDetails">
            <b>{profileName(user)}</b>
            <small>{user.email}</small>
          </div>
          {!editing && (
            <IconButton
              label={tr('Modifier mon nom')}
              variant="ghost"
              onClick={() => {
                setName(profileName(user))
                setEditing(true)
                setMessage('')
              }}
            >
              <Pencil />
            </IconButton>
          )}
        </div>
        {editing && (
          <form
            className="profileEdit"
            onSubmit={(event) => {
              event.preventDefault()
              void saveName()
            }}
          >
            <Field
              label={tr('Nom affiché')}
              autoComplete="nickname"
              autoFocus
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!!busy}
            />
            <Button
              size="sm"
              disabled={!!busy}
              variant="ghost"
              onClick={() => {
                setEditing(false)
                setMessage('')
              }}
            >
              {tr('Annuler')}
            </Button>
            <Button
              size="sm"
              type="submit"
              variant="primary"
              busy={busy === 'name' ? tr('Enregistrement…') : undefined}
              disabled={!name.trim() || !!busy}
            >
              {tr('Enregistrer')}
            </Button>
          </form>
        )}
        <a className="button" href={local('/profile')}>
          <UserRound />
          {tr('Mon profil')}
        </a>
        <ListShortcut list={account.list} />
        <ArchiveDownload key={user.id} owner={user.id} db={db} />
        <a className="button" href={local('/workspace')}>
          {tr('Mon espace')}
        </a>
        <Button
          disabled={!!busy}
          busy={busy === 'logout' ? tr('Déconnexion…') : undefined}
          onClick={() => submit('logout')}
        >
          <LogOut />
          {tr('Se déconnecter')}
        </Button>
        {message && <p role="alert">{message}</p>}
      </>
    )
  if (sent)
    return (
      <EmptyState
        compact
        kind="sent"
        title={tr('Vérifie ta boîte mail')}
        actions={<Button onClick={() => switchTo('link')}>Retour à la connexion</Button>}
      >
        {mode === 'forgot' ? (
          tr(
            'Si cette adresse possède un compte, tu recevras un lien pour choisir un nouveau mot de passe.',
          )
        ) : (
          <>
            {tr('Ouvre le lien envoyé à')} <b>{email.trim()}</b> {tr('pour te connecter.')}
          </>
        )}
      </EmptyState>
    )
  return (
    <>
      <h2>
        {recovery
          ? tr('Nouveau mot de passe')
          : mode === 'forgot'
            ? tr('Mot de passe oublié')
            : tr('Connexion à Watch Peak')}
      </h2>
      {!recovery && mode !== 'forgot' && (
        <>
          <p>
            {tr(
              'Connecte-toi pour noter les titres et les épisodes et retrouver ta liste sur tous tes appareils.',
            )}
          </p>
          {!!providers.length && (
            <div className="socialLogin">
              {providers.map((provider) =>
                provider === 'apple' && appleId && apple === 'failed' ? (
                  <Button key={provider} disabled={!!busy} onClick={() => retryApple((n) => n + 1)}>
                    <img src="/brand/apple.svg" width="19" height="19" alt="" />
                    {tr('Réessayer')} · Apple
                  </Button>
                ) : (
                  <Button
                    key={provider}
                    disabled={!!busy}
                    busy={
                      busy === provider
                        ? tr('Connexion…')
                        : provider === 'apple' && appleId && !apple
                          ? tr('Chargement…')
                          : undefined
                    }
                    onClick={() => submit(provider)}
                  >
                    <img src={'/brand/' + provider + '.svg'} width="19" height="19" alt="" />
                    {tr('Continuer avec')} {provider === 'apple' ? 'Apple' : 'Google'}
                  </Button>
                ),
              )}
              {socialError && <p role="alert">{socialError}</p>}
            </div>
          )}
          <Segmented
            label={tr('Méthode de connexion')}
            value={mode}
            options={[
              ['link', 'Lien par e-mail'],
              ['password', 'Mot de passe'],
            ]}
            onChange={(v) => switchTo(v === 'password' ? 'password' : 'link')}
          />
        </>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const invalid = e.currentTarget.querySelector<HTMLInputElement>('input:invalid')
          if (invalid) {
            setMessage(
              invalid.type === 'password'
                ? recovery
                  ? 'Utilise au moins 8 caractères.'
                  : 'Indique ton mot de passe.'
                : email.trim()
                  ? 'Vérifie le format de ton adresse e-mail.'
                  : 'Indique ton adresse e-mail.',
            )
            invalid.focus()
            return
          }
          void submit('email')
        }}
      >
        {!recovery && (
          <Field
            required
            type="email"
            label={tr('Adresse e-mail')}
            autoComplete="email"
            placeholder={tr('toi@exemple.fr')}
            icon={Mail}
            error={!email.trim() || mode !== 'password' ? message : undefined}
            value={email}
            readOnly={!!busy}
            onChange={(e) => {
              setEmail(e.target.value)
              setMessage('')
            }}
          />
        )}
        {(mode === 'password' || recovery) && (
          <Field
            required
            icon={LockKeyhole}
            type="password"
            label={recovery ? tr('Nouveau mot de passe') : tr('Mot de passe')}
            minLength={recovery ? 8 : 1}
            autoComplete={recovery ? 'new-password' : 'current-password'}
            value={password}
            readOnly={!!busy}
            error={recovery || email.trim() ? message : undefined}
            onChange={(e) => {
              setPassword(e.target.value)
              setMessage('')
            }}
          />
        )}
        <Button
          type="submit"
          variant="primary"
          disabled={!!busy}
          busy={busy === 'email' ? tr('Vérification…') : undefined}
        >
          {recovery
            ? tr('Enregistrer')
            : mode === 'password'
              ? tr('Se connecter')
              : mode === 'forgot'
                ? tr('Réinitialiser mon mot de passe')
                : tr('Recevoir mon lien de connexion')}
        </Button>
        {!recovery && mode !== 'link' && (
          <Button variant="ghost" onClick={() => switchTo(mode === 'forgot' ? 'password' : 'forgot')}>
            {mode === 'forgot' ? tr('Retour') : tr('Mot de passe oublié ?')}
          </Button>
        )}
      </form>
    </>
  )
}
export function Rate({
  title,
  episode,
  account,
  close,
}: AccountProps & { title: Title; episode: Episode | null }) {
  const { tr } = useLocale()

  if (account.pending) return <Loader label={tr('Chargement de ta note…')} />
  return <VoteForm title={title} episode={episode} account={account} close={close} />
}
function VoteForm({
  title,
  episode,
  account,
  close,
}: AccountProps & { title: Title; episode: Episode | null }) {
  const { tr } = useLocale()

  const key = episode ? keyOf(episode) : '0x0'
  const current = account.votes[key]
  const [value, setValue] = useState(current || 0)
  const step = (amount: number) =>
    setValue((v) => Math.max(1, Math.min(100, Math.round(v * 10) + amount)) / 10)
  const [busy, setBusy] = useState<number>()
  const [error, setError] = useState(false)
  async function submit(v: number) {
    setBusy(v)
    setError(false)
    try {
      await account.vote(episode, v)
      close()
    } catch {
      setError(true)
      setBusy(undefined)
    }
  }
  return (
    <>
      <small>
        {title.name}
        {episode && ' ' + tr('· Saison') + ' ' + episode.s + ' ' + tr('· Épisode') + ' ' + episode.e}
      </small>
      {episode && (
        <>
          <h2>{episode.name}</h2>
          <div className="episodeDetail">
            <Artwork src={episode.image} />
            <div className="episodeScores">
              {scoreSources(episode.scores).map(([source, n]) => {
                const href = episodeSourceUrl(title, episode, source)
                const row = (
                  <>
                    <span className="episodeIdentity">
                      <Source name={source} />
                      <VoteCount count={episodeVotes(episode, source)} />
                    </span>
                    <b>
                      {scoreText(n)}
                      {n != null && <small>/10</small>}
                    </b>
                    {href && <ArrowUpRight aria-hidden="true" size={14} />}
                  </>
                )
                return href ? (
                  <a
                    key={source}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={tr('Voir les notes sur') + ' ' + source}
                  >
                    {row}
                  </a>
                ) : (
                  <div key={source} data-community={source === 'Watch Peak'}>
                    {row}
                  </div>
                )
              })}
              {!Object.keys(episode.scores).length && (
                <p>{tr('Aucune note pour cet épisode. Donne la première.')}</p>
              )}
            </div>
          </div>
        </>
      )}
      {account.config && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            close()
            const hash = discussionHash({ season: episode?.s ?? 0, episode: episode?.e ?? 0 })
            if (location.hash === hash) window.dispatchEvent(new Event('hashchange'))
            else location.hash = hash
          }}
        >
          <MessageCircle />
          {tr(episode ? 'Discuter de cet épisode' : 'Rejoindre la discussion')}
        </Button>
      )}
      {account.user ? (
        <>
          <div className="voteHeading">
            <h2>{tr('Ta note sur 10')}</h2>
            <div className="voteStepper">
              <IconButton
                label={tr('Retirer un dixième')}
                size="sm"
                disabled={busy != null || value <= 0.1}
                onClick={() => step(-1)}
              >
                <Minus />
              </IconButton>
              <output aria-label={tr('Ta note sur 10')}>{value ? scoreText(value) : '—'}</output>
              <IconButton
                label={tr('Ajouter un dixième')}
                size="sm"
                disabled={busy != null || value >= 10}
                onClick={() => step(1)}
              >
                <Plus />
              </IconButton>
            </div>
          </div>
          {account.privateVotes.has(key) && (
            <small className="privateVote">
              <LockKeyhole size={14} />
              {tr('Note privée, exclue de la moyenne publique.')}
            </small>
          )}
          <div className="numbers" role="group" aria-label={tr('Ta note sur 10')}>
            {Array.from({ length: 10 }, (_, i) => (
              <button
                key={i}
                className="ratingTile"
                disabled={busy != null}
                aria-pressed={i + 1 === value}
                onClick={() => setValue(i + 1)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="actions">
            <Button
              variant="primary"
              busy={busy ? tr('Enregistrement…') : undefined}
              disabled={!value || busy != null}
              onClick={() => submit(value)}
            >
              <Star />
              {tr('Enregistrer')}
            </Button>
            {!!current && (
              <Button
                variant="danger"
                busy={busy === 0 ? tr('Suppression…') : undefined}
                disabled={busy != null}
                onClick={() => submit(0)}
              >
                <Trash2 />
                {tr('Retirer')}
              </Button>
            )}
          </div>
          {error && <p role="alert">{tr('La note n’a pas été modifiée. Réessaie.')}</p>}
        </>
      ) : (
        <Account account={account} close={close} />
      )}
    </>
  )
}

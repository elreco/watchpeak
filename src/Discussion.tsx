import { titlePath } from '../shared/pages.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Flag,
  MessageCircle,
  MessageSquare,
  MessageSquareReply,
  Pencil,
  Send,
  SmilePlus,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import type { Title } from '../shared/model.ts'
import { memberPath, discussionHash, discussionRoute, type Target } from '../shared/social.ts'
import {
  Avatar,
  Mark,
  When,
  CopyLink,
  PageEnd,
  change,
  useSocial,
  type Message,
  type Session,
  type SocialProps,
} from './social.tsx'
import { Button, IconButton, Choice } from './ui/components.tsx'
import { useLocale } from './Locale.tsx'

const kinds = [
  ['like', 'Utile'],
  ['love', 'J’adore'],
  ['laugh', 'Drôle'],
  ['wow', 'Surprenant'],
  ['sad', 'Triste'],
  ['dislike', 'Pas utile'],
] as const
const symbols: Record<string, string> = {
  love: '❤️',
  like: '👍',
  laugh: '😂',
  wow: '😮',
  sad: '😢',
  dislike: '👎',
}
const toEpisode = (t: Target) => 'S' + t.season + ' · E' + t.episode
const failedMessage = 'Action impossible. Réessaie.'

function Composer({
  account,
  context,
  parent,
  edit,
  done,
  cancel,
}: {
  account: Session
  context: Target
  parent?: Message
  edit?: Message
  done: (item: Message) => void
  cancel?: () => void
}) {
  const { tr } = useLocale()
  const [body, setBody] = useState(edit?.body ?? '')
  const [spoiler, setSpoiler] = useState(edit?.spoiler ?? parent?.spoiler ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = !!body.trim() && !busy
  async function submit() {
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      const next = await change<Message>(account, edit ? 'edit' : 'post', {
        title: context.title,
        season: context.season,
        episode: context.episode,
        id: edit?.id,
        parent: parent?.id,
        body: body.trim(),
        spoiler,
      })
      setBody('')
      setSpoiler(false)
      done(next)
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'limit'
          ? 'Tu publies trop vite. Réessaie dans une minute.'
          : failedMessage,
      )
    } finally {
      setBusy(false)
    }
  }
  const label = tr(edit ? 'Modifier le commentaire' : parent ? 'Répondre' : 'Ajouter un commentaire')
  return (
    <form
      className="composer"
      onSubmit={(ev) => {
        ev.preventDefault()
        void submit()
      }}
    >
      {parent && (
        <small>
          <MessageSquareReply /> {tr('Répondre à')} @{parent.handle}
        </small>
      )}
      <textarea
        value={body}
        rows={2}
        maxLength={2000}
        autoFocus={!!cancel}
        aria-label={label}
        placeholder={label + '…'}
        required
        disabled={busy}
        onChange={(ev) => setBody(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
            ev.preventDefault()
            void submit()
          } else if (ev.key === 'Escape') cancel?.()
        }}
      />
      {error && <p role="alert">{tr(error)}</p>}
      <div className="composerActions">
        <button
          className="socialAction spoilerToggle"
          type="button"
          aria-pressed={spoiler}
          onClick={() => setSpoiler((v) => !v)}
        >
          <EyeOff /> {tr('Spoiler')}
          {spoiler && <Check />}
        </button>
        {body.length > 1700 && <small>{body.length}/2000</small>}
        {cancel && (
          <IconButton label={tr('Annuler')} size="sm" variant="ghost" onClick={cancel} disabled={busy}>
            <X />
          </IconButton>
        )}
        <Button
          size="sm"
          variant="primary"
          type="submit"
          disabled={!valid}
          busy={busy ? tr('Enregistrement…') : undefined}
        >
          <Send />
          {tr(edit ? 'Enregistrer' : parent ? 'Répondre' : 'Publier')}
        </Button>
      </div>
    </form>
  )
}

type BranchProps = SocialProps & {
  active: boolean
  updateCount: (step: number) => void
  episodeScope: boolean
  remove: (id: string) => void
}
function Comment({
  item,
  active,
  updateCount,
  remove,
  episodeScope,
  account,
  signIn,
}: BranchProps & { item: Message }) {
  const { tr, local } = useLocale()
  const [post, setPost] = useState(item)
  const [visible, reveal] = useState(!item.spoiler)
  const [mode, setMode] = useState<'edit' | 'delete' | 'reply' | 'report' | 'react' | ''>('')
  const [expanded, expand] = useState<boolean | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [added, setAdded] = useState<Message[]>([])
  const tray = useRef<HTMLDivElement>(null)
  const replies = useSocial<Message>(
    account,
    'thread',
    { title: post.title, parent: post.id },
    expanded !== undefined,
  )
  const fetched = replies.data?.items ?? []
  const children = [...fetched, ...added.filter((a) => !fetched.some((f) => a.id === f.id))]
  useEffect(() => {
    if (mode !== 'react') return
    const out = (ev: Event) => {
      if (ev.target instanceof Node && !tray.current?.contains(ev.target)) setMode('')
    }
    const escape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMode('')
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', out)
    document.addEventListener('focusin', out)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('focusin', out)
    }
  }, [mode])
  const login = () => {
    if (!account.user) signIn()
    else if (!active) location.assign(local('/profile'))
  }
  async function act(op: 'report' | 'delete' | 'react', kind?: string) {
    if (!account.user) {
      login()
      return
    }
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      const patch = await change<Partial<Message>>(account, op, {
        id: post.id,
        kind: kind === post.reaction ? null : kind,
      })
      setPost((prev) => ({ ...prev, ...patch }))
      setMode('')
      if (op === 'delete') {
        updateCount(-1)
        if (!patch.replies) remove(post.id)
      }
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const url = local(titlePath({ id: post.title }) + discussionHash(post, post.id))
  const canShow = visible || !post.spoiler
  const depth = Math.min(3, post.depth)
  return (
    <article className="threadItem" data-indent={depth} data-has-replies={expanded}>
      {post.deleted ? (
        <p className="removedComment">{tr('Commentaire indisponible')}</p>
      ) : (
        <>
          <div className="commentHead">
            <a className="commentAuthor" href={local(memberPath(post.handle))}>
              <Avatar person={post} />
              <b>@{post.handle}</b>
            </a>
            {post.score != null && <Mark value={post.score} />}
            {!episodeScope && !!post.season && (
              <a className="episodeTag" href={discussionHash(post)}>
                {toEpisode(post)}
              </a>
            )}
            <When at={post.created} />
            {post.edited && <small>{tr('Modifié')}</small>}
            <CopyLink compact url={url} />
          </div>
          <div className="commentText">
            {mode === 'edit' ? (
              <Composer
                account={account}
                context={post}
                edit={post}
                cancel={() => setMode('')}
                done={(next) => {
                  setPost(next)
                  setMode('')
                  reveal(true)
                }}
              />
            ) : !canShow ? (
              <button className="spoilerCover" type="button" onClick={() => reveal(true)}>
                <EyeOff />
                {tr('Afficher le spoiler')}
              </button>
            ) : (
              <>
                {post.spoiler && (
                  <button type="button" className="hideSpoiler" onClick={() => reveal(false)}>
                    <EyeOff />
                    {tr('Masquer le spoiler')}
                  </button>
                )}
                <p dir="auto">{post.body}</p>
              </>
            )}
          </div>
          {mode !== 'edit' && (
            <div className="commentActions">
              <div className="reactAnchor" ref={tray}>
                <button
                  className="socialAction"
                  aria-expanded={mode === 'react'}
                  title={tr('Réagir')}
                  aria-label={tr('Réagir')}
                  onClick={() => (account.user ? setMode(mode === 'react' ? '' : 'react') : login())}
                >
                  <SmilePlus />
                </button>
                {mode === 'react' && (
                  <div role="group" className="reactionTray" aria-label={tr('Réagir')}>
                    {kinds.map(([key, label]) => (
                      <button
                        type="button"
                        disabled={busy}
                        key={key}
                        aria-pressed={post.reaction === key}
                        aria-label={tr(label)}
                        title={tr(label)}
                        onClick={() => act('react', key)}
                      >
                        {symbols[key]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {kinds.map(
                ([key, label]) =>
                  !!post.reactions?.[key] && (
                    <button
                      type="button"
                      className="reactionPill"
                      disabled={busy}
                      key={key}
                      aria-pressed={post.reaction === key}
                      title={tr(label)}
                      aria-label={tr(label) + ' · ' + post.reactions[key]}
                      onClick={() => act('react', key)}
                    >
                      {symbols[key]} {post.reactions[key]}
                    </button>
                  ),
              )}
              {post.depth < 8 && (
                <button
                  type="button"
                  className="socialAction"
                  aria-expanded={mode === 'reply'}
                  onClick={() => (active ? setMode(mode === 'reply' ? '' : 'reply') : login())}
                >
                  <MessageSquareReply />
                  {tr('Répondre')}
                </button>
              )}
              <div className="commentOwner">
                {post.mine ? (
                  <>
                    <button
                      type="button"
                      className="socialAction"
                      title={tr('Modifier')}
                      aria-label={tr('Modifier')}
                      onClick={() => setMode('edit')}
                    >
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      className="socialAction"
                      aria-label={tr('Supprimer')}
                      title={tr('Supprimer')}
                      onClick={() => setMode('delete')}
                    >
                      <Trash2 />
                    </button>
                  </>
                ) : post.reported ? (
                  <small>
                    <Check />
                    {tr('Signalé')}
                  </small>
                ) : (
                  <button
                    aria-label={tr('Signaler')}
                    title={tr('Signaler')}
                    type="button"
                    className="socialAction"
                    onClick={() => (account.user ? setMode('report') : login())}
                  >
                    <Flag />
                  </button>
                )}
              </div>
            </div>
          )}
          {error && <p role="alert">{tr(failedMessage)}</p>}
          {(mode === 'delete' || mode === 'report') && (
            <div className="confirmComment">
              <span>
                {tr(
                  mode === 'delete'
                    ? 'Supprimer ce commentaire ? Les réponses resteront visibles.'
                    : 'Signaler ce commentaire à la modération ?',
                )}
              </span>
              <div className="actions">
                <Button size="sm" disabled={busy} variant="ghost" onClick={() => setMode('')}>
                  {tr('Annuler')}
                </Button>
                <Button size="sm" disabled={busy} variant="danger" onClick={() => act(mode)}>
                  {tr(mode === 'delete' ? 'Supprimer' : 'Signaler')}
                </Button>
              </div>
            </div>
          )}
          {mode === 'reply' && (
            <Composer
              account={account}
              context={post}
              parent={post}
              cancel={() => setMode('')}
              done={(next) => {
                setAdded((old) => [...old, next])
                setPost((p) => ({ ...p, replies: p.replies + 1 }))
                updateCount(1)
                expand(true)
                setMode('')
              }}
            />
          )}
        </>
      )}
      {!!post.replies && (
        <div className="responseTree">
          <button
            className="socialLink"
            aria-expanded={!!expanded}
            type="button"
            onClick={() => expand(!expanded)}
          >
            {expanded ? <ChevronUp /> : <ChevronDown />}
            {expanded
              ? tr('Masquer les réponses')
              : post.replies + ' ' + tr(post.replies === 1 ? 'réponse' : 'réponses')}
          </button>
          {expanded !== undefined && (
            <div className="replyList" hidden={!expanded}>
              {children.map((child) => (
                <Comment
                  key={child.id}
                  account={account}
                  signIn={signIn}
                  active={active}
                  updateCount={updateCount}
                  remove={(id) => {
                    setPost((p) => ({ ...p, replies: Math.max(0, p.replies - 1) }))
                    setAdded((old) => old.filter((c) => c.id !== id))
                    replies.update((r) => ({ ...r, items: r.items.filter((c) => c.id !== id) }))
                  }}
                  episodeScope
                  item={child}
                />
              ))}
              <PageEnd state={replies} />
            </div>
          )}
        </div>
      )}
    </article>
  )
}

type Scope = NonNullable<ReturnType<typeof discussionRoute>>
function Thread({
  account,
  signIn,
  title,
  scope,
  sort,
}: { title: Title; scope: Scope; sort: string } & SocialProps) {
  const { tr, local } = useLocale()
  const state = useSocial<Message>(account, 'thread', { title: title.id, ...scope, sort })
  const page = state.data
  const active = !!account.user && !!page?.handle
  const total = page?.total ?? 0
  const rows = page?.items ?? []
  const context = { title: title.id, season: scope.season ?? 0, episode: scope.episode ?? 0 }
  return (
    <>
      {scope.focus ? (
        <a className="socialLink" href={discussionHash(context)}>
          <ArrowLeft />
          {tr('Voir toute la discussion')}
        </a>
      ) : (
        page && (
          <>
            {active ? (
              <div className="newComment">
                <Avatar person={{ handle: page.handle!, tint: page.tint ?? 0, avatar: page.avatar }} />
                <Composer
                  account={account}
                  context={context}
                  done={(next) => {
                    state.update((p) => ({ ...p, items: [next, ...p.items], total: (p.total ?? 0) + 1 }))
                  }}
                />
              </div>
            ) : (
              <div className="joinConversation">
                <div>
                  <MessageSquare />
                  <p>
                    {tr(
                      !account.user
                        ? 'Connecte-toi pour commenter et réagir.'
                        : 'Active ton profil public pour commenter.',
                    )}
                  </p>
                </div>
                {!account.user ? (
                  <Button size="sm" onClick={signIn}>
                    <UserRound />
                    {tr('Connexion')}
                  </Button>
                ) : (
                  <a className="button" data-size="sm" href={local('/profile')}>
                    {tr('Mon profil')}
                  </a>
                )}
              </div>
            )}
          </>
        )
      )}
      {page && (
        <div className="discussionSummary">
          <b>
            {scope.focus
              ? tr('Discussion')
              : total + ' ' + tr(total === 1 ? 'commentaire' : 'commentaires')}
          </b>
          {scope.season ? (
            <span>
              {title.episodes.find((e) => e.s === scope.season && e.e === scope.episode)?.name}
            </span>
          ) : null}
        </div>
      )}
      {rows.map((item) => (
        <Comment
          item={item}
          account={account}
          signIn={signIn}
          active={active}
          episodeScope={scope.season != null}
          key={item.id}
          updateCount={(step) =>
            state.update((p) => ({ ...p, total: Math.max(0, (p.total ?? 0) + step) }))
          }
          remove={(id) => state.update((p) => ({ ...p, items: p.items.filter((c) => c.id !== id) }))}
        />
      ))}
      {page && !rows.length && (
        <p className="emptyComments">
          {tr(scope.focus ? 'Commentaire indisponible' : 'Aucun commentaire pour le moment.')}
        </p>
      )}
      <PageEnd state={state} />
    </>
  )
}

export function Discussion({ account, signIn, title }: SocialProps & { title: Title }) {
  const { tr } = useLocale()
  const ref = useRef<HTMLElement>(null)
  const [ready, setReady] = useState(false)
  const [scope, setScope] = useState<Scope>({ season: undefined, episode: undefined, focus: undefined })
  const [sort, setSort] = useState('recent')
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const follow = () => {
      const state = discussionRoute(location.hash)
      if (!state) return
      setScope(state)
      setReady(true)
      requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }))
    }
    follow()
    window.addEventListener('hashchange', follow)
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                setReady(true)
                observer?.disconnect()
              }
            },
            { rootMargin: '500px' },
          )
        : undefined
    if (observer) observer.observe(el)
    else setReady(true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('hashchange', follow)
    }
  }, [])
  const seasons = Array.from(new Set(title.episodes.map((e) => e.s)))
  const episodes = title.episodes.filter((e) => e.s === scope.season)
  function jump(s?: number, e?: number) {
    location.hash = discussionHash(s == null ? undefined : { season: s, episode: e ?? 0 })
  }
  return (
    <section id="discussion" className="panel discussion" ref={ref}>
      <div className="discussionTop">
        <h2>
          <MessageCircle />
          {tr('Discussions')}
        </h2>
        <div className="discussionControls">
          {seasons.length > 0 && (
            <Choice
              label={tr('Discussion')}
              value={String(scope.season ?? 'all')}
              options={['all', '0', ...seasons.map(String)]}
              renderOption={(s) =>
                s === 'all' ? tr('Tout') : s === '0' ? tr('La série') : tr('Saison') + ' ' + s
              }
              onChange={(s) =>
                s === 'all'
                  ? jump()
                  : jump(Number(s), title.episodes.find((ep) => ep.s === Number(s))?.e)
              }
            />
          )}
          {!!scope.season && (
            <Choice
              label={tr('Épisode')}
              value={String(scope.episode)}
              options={episodes.map((ep) => String(ep.e))}
              renderOption={(e) => tr('Épisode') + ' ' + e}
              onChange={(e) => jump(scope.season, Number(e))}
            />
          )}
          {!scope.focus && (
            <Choice
              label={tr('Trier')}
              options={['recent', 'popular']}
              value={sort}
              renderOption={(v) => tr(v === 'recent' ? 'Plus récents' : 'Plus de réactions')}
              onChange={setSort}
            />
          )}
        </div>
      </div>
      {ready ? (
        <Thread
          key={[scope.season, scope.episode, scope.focus, sort, account.user?.id].join('/')}
          account={account}
          signIn={signIn}
          scope={scope}
          sort={sort}
          title={title}
        />
      ) : (
        <div className="threadPlaceholder" />
      )}
    </section>
  )
}

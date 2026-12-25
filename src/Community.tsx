import { titlePath } from '../shared/pages.ts'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChartNoAxesColumn,
  ChevronRight,
  Eye,
  EyeOff,
  LockKeyhole,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Search,
  Star,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { type Card, scoreText, singular } from '../shared/model.ts'
import { localTitle } from '../shared/locale.ts'
import { memberPath, discussionHash, type Target } from '../shared/social.ts'
import { useLocale } from './Locale.tsx'
import { Button, Field, IconButton, Segmented, Choice } from './ui/components.tsx'
import { Artwork, EmptyState, PanelLoading } from './ui/feedback.tsx'
import { scale } from './ui/scale.ts'
import { useResource } from './useResource.ts'
import {
  type Member,
  type Message,
  type Rating,
  type SocialProps,
  type Session,
  Avatar,
  CopyLink,
  Mark,
  PageEnd,
  When,
  change,
  useSocial,
} from './social.tsx'

function Histogram({ profile, mini = false }: { profile: Member; mini?: boolean }) {
  const { tr } = useLocale()
  const max = Math.max(...Object.values(profile.distribution), 1)
  return (
    <div
      className={'memberChart' + (mini ? ' mini' : '')}
      aria-label={tr('Répartition des notes')}
      role="img"
    >
      {Array.from({ length: 10 }, (_, i) => {
        const n = profile.distribution[i + 1] || 0
        return (
          <span
            key={i}
            title={
              i + 0.1 + '–' + (i + 1) + '/10 · ' + n + ' ' + tr(n === 1 ? 'note' : 'notes').toLowerCase()
            }
          >
            <span>
              <i
                style={{
                  height: n ? Math.max(8, (n / max) * 100) + '%' : '3px',
                  background: n ? scale(i + 1).fill : 'var(--edge)',
                }}
              />
            </span>
            {!mini && <small>{i + 1}</small>}
          </span>
        )
      })}
    </div>
  )
}
function MemberTile({ person, compact }: { person: Member; compact: boolean }) {
  const { tr, local } = useLocale()
  return (
    <a className="personCard" data-tone={person.tint} href={local(memberPath(person.handle))}>
      <Avatar person={person} />
      <span className="personBio">
        <b>@{person.handle}</b>
        <span>
          <span>
            <Star />
            {person.votes} {tr(person.votes === 1 ? 'note' : 'notes')}
          </span>
          <span>
            <MessageCircle />
            {person.comments} <span className="sr-only">{tr('Commentaires')}</span>
          </span>
        </span>
      </span>
      {person.votes && !compact ? <Histogram profile={person} mini /> : <ChevronRight />}
    </a>
  )
}
export function MemberSearch({ account, compact = false }: { account: Session; compact?: boolean }) {
  const { tr, local } = useLocale()
  const [value, setValue] = useState('')
  const q = value.trim().replace(/^@/, '')
  const state = useSocial<Member>(account, 'members', { q })
  const members = state.data?.items
  return (
    <div className={'memberSearch' + (compact ? ' compact' : '')}>
      <Field
        type="search"
        autoComplete="off"
        autoFocus={compact}
        label={tr('Rechercher un membre')}
        hideLabel
        icon={Search}
        maxLength={25}
        placeholder={tr('Rechercher par pseudo…')}
        value={value}
        action={
          value && (
            <IconButton variant="ghost" label={tr('Effacer')} size="sm" onClick={() => setValue('')}>
              <X />
            </IconButton>
          )
        }
        onChange={(ev) => setValue(ev.target.value)}
      />
      {!compact && <h2>{tr(q ? 'Résultats' : 'Membres actifs')}</h2>}
      <div className="membersGrid" aria-busy={state.pending}>
        {members?.map((person) => (
          <MemberTile key={person.handle} person={person} compact={compact} />
        ))}
        {!members &&
          state.pending &&
          Array.from({ length: compact ? 3 : 6 }, (_, i) => <div key={i} className="skeleton" />)}
      </div>
      {members?.length === 0 && (
        <EmptyState kind="search" compact title={tr('Aucun membre trouvé')}>
          {tr('Vérifie le pseudo ou essaie avec moins de lettres.')}
        </EmptyState>
      )}
      <PageEnd state={state} />
      {compact && (
        <a href={local('/community')} className="socialLink">
          {tr('Voir la communauté')}
          <ArrowUpRight />
        </a>
      )}
    </div>
  )
}

function TextPreview({ item }: { item: Message }) {
  const { tr } = useLocale()
  const [show, reveal] = useState(false)
  if (item.spoiler && !show)
    return (
      <button type="button" className="spoilerCover" onClick={() => reveal(true)}>
        <EyeOff />
        {tr('Afficher le spoiler')}
      </button>
    )
  return (
    <p className="socialExcerpt" dir="auto" data-private={item.hidden}>
      {item.body}
    </p>
  )
}
const epLabel = (item: Target) => 'S' + item.season + ' · E' + item.episode
function MediaGroup({
  rows,
  recent,
  account,
  onRemove,
}: {
  rows: (Message | Rating)[]
  recent?: boolean
  account: Session
  onRemove?: () => void
}) {
  const { tr, local, locale } = useLocale()
  const ids = Array.from(new Set(rows.map((t) => t.title))).sort()
  const lookup = useResource<Card[]>(ids.length ? '/ui/labels?ids=' + ids.join(',') : '')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function remove(id: string) {
    setBusy(true)
    setFailed(false)
    try {
      await change(account, 'delete', { id })
      onRemove?.()
      setConfirm('')
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {rows.map((item) => {
        const c = lookup.data?.find((t) => t.id === item.title)
        const card = c ? localTitle(c, locale) : undefined
        const isComment = 'body' in item
        const link = local(
          titlePath({ id: item.title }) +
            (isComment && !item.hidden
              ? discussionHash(item, item.id)
              : item.season
                ? discussionHash(item)
                : ''),
        )
        const key = isComment ? item.id : [item.title, item.season, item.episode].join('-')
        return (
          <article className={isComment ? 'socialStory' : 'ratedTitle'} key={key}>
            {isComment && !item.hidden && recent && (
              <div className="storyHead">
                <a href={local(memberPath(item.handle))}>
                  <Avatar person={item} />
                  <b>@{item.handle}</b>
                </a>
                <When at={item.created} />
              </div>
            )}
            <a className="socialMedia" href={link}>
              <Artwork src={card?.poster} />
              <span>
                {lookup.pending && !card ? (
                  <span className="skeleton labelSkeleton" />
                ) : (
                  <b>{card?.name ?? tr('Voir la fiche')}</b>
                )}
                <small>
                  {[
                    card ? tr(singular[card.kind]) : undefined,
                    item.season ? epLabel(item) : card?.year,
                    !card && !lookup.pending ? item.title : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              {item.score ? <Mark value={item.score} /> : <ChevronRight />}
            </a>
            {isComment && (
              <>
                <TextPreview item={item} />
                <div className="storyFoot">
                  {!recent && <When at={item.created} />}
                  {item.hidden ? (
                    confirm === item.id ? (
                      <>
                        <Button size="sm" onClick={() => setConfirm('')}>
                          {tr('Annuler')}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() => remove(item.id)}
                        >
                          {tr('Confirmer la suppression')}
                        </Button>
                      </>
                    ) : (
                      <IconButton
                        size="sm"
                        label={tr('Supprimer')}
                        variant="ghost"
                        onClick={() => setConfirm(item.id)}
                      >
                        <Trash2 />
                      </IconButton>
                    )
                  ) : (
                    <a className="socialLink" href={link}>
                      <MessageCircle />
                      {tr('Voir la discussion')}
                      <ChevronRight />
                    </a>
                  )}
                </div>
                {failed && confirm === item.id && (
                  <small role="alert">{tr('Action impossible. Réessaie.')}</small>
                )}
              </>
            )}
          </article>
        )
      })}
    </>
  )
}
function MediaList({
  items,
  ...props
}: {
  items: (Message | Rating)[]
  recent?: boolean
  account: Session
  onRemove?: () => void
}) {
  return (
    <>
      {Array.from({ length: Math.ceil(items.length / 12) }, (_, index) => (
        <MediaGroup key={index} rows={items.slice(index * 12, index * 12 + 12)} {...props} />
      ))}
    </>
  )
}
function Directory({ account }: SocialProps) {
  const { tr, local } = useLocale()
  const state = useSocial<Message>(account, 'recent', {})
  const [show, setShow] = useState('members')
  return (
    <main className="wrap socialHub">
      <div className="socialHeading">
        <div>
          <h1>{tr('Communauté')}</h1>
          <p>{tr('Découvre les notes et les discussions de la communauté.')}</p>
        </div>
        <a className="button" href={local('/profile')}>
          <UserRound />
          {tr('Mon profil')}
        </a>
      </div>
      <div className="socialMobileTabs">
        <Segmented
          label={tr('Communauté')}
          options={[
            ['members', 'Membres'],
            ['feed', 'Discussions'],
          ]}
          value={show}
          onChange={setShow}
        />
      </div>
      <div className="communityColumns" data-show={show}>
        <MemberSearch account={account} />
        <aside className="panel recentFeed">
          <h2>
            <MessagesSquare />
            {tr('Dernières discussions')}
          </h2>
          {state.data?.items.length === 0 && <p>{tr('Aucun commentaire pour le moment.')}</p>}
          <MediaList items={state.data?.items ?? []} recent account={account} />
          <PageEnd state={state} />
        </aside>
      </div>
    </main>
  )
}
const colors = ['Violet', 'Lagon', 'Bleu', 'Rose', 'Menthe', 'Citron']
export function EditMember({
  account,
  profile,
  close,
  saved,
}: {
  account: Session
  profile?: Member | null
  close?: () => void
  saved: (handle: string) => void
}) {
  const { tr } = useLocale()
  const [handle, setHandle] = useState(profile?.handle ?? '')
  const [tint, setTint] = useState(profile?.tint ?? 0)
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [listed, setListed] = useState(profile?.listed ?? true)
  const [sharing, setSharing] = useState<Member['sharing']>(profile?.sharing ?? 'none')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const options: Record<Member['sharing'], string> = {
    none: 'Aucune note',
    reviews: 'Notes déjà partagées',
    all: 'Toutes mes notes publiques',
  }
  const valid = /^[a-zA-Z0-9_]{3,24}$/.test(handle) || handle === profile?.handle
  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    setError('')
    try {
      await change(account, 'save', { handle, tint, bio, listed, sharing })
      saved(handle)
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'taken'
          ? 'Ce pseudo est déjà pris.'
          : 'Action impossible. Réessaie.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="panel memberForm"
      onSubmit={(ev) => {
        ev.preventDefault()
        void submit()
      }}
    >
      <h2>{tr(profile ? 'Modifier mon profil' : 'Créer mon profil')}</h2>
      <div className="colorPicker">
        <Avatar person={{ handle: handle || '?', tint }} />
        <div role="group" aria-label={tr('Palette')}>
          {colors.map((name, i) => (
            <button
              type="button"
              key={name}
              data-tone={i}
              title={tr(name)}
              aria-label={tr(name)}
              aria-pressed={i === tint}
              onClick={() => setTint(i)}
            >
              {i === tint && <Check />}
            </button>
          ))}
        </div>
      </div>
      <Field
        label={tr('Ton pseudo')}
        value={handle}
        onChange={(ev) => setHandle(ev.target.value)}
        autoComplete="off"
        maxLength={24}
        required
        hint={tr('3 à 24 caractères, lettres, chiffres et tiret bas.')}
      />
      <Field
        label={tr('Bio')}
        value={bio}
        onChange={(ev) => setBio(ev.target.value)}
        maxLength={180}
        placeholder={tr('Un film culte, une série du moment…')}
      />
      <label className="listedCheck">
        <input type="checkbox" checked={listed} onChange={(ev) => setListed(ev.target.checked)} />
        {tr('Profil public')}
      </label>
      <small>
        {tr(
          listed
            ? 'Ton pseudo, ta bio et tes commentaires publics seront visibles de tous.'
            : 'Ton profil et tes commentaires seront masqués. Tu pourras les republier ici.',
        )}
      </small>
      {listed && (
        <div className="sharingChoice">
          <b>{tr('Notes visibles sur ton profil')}</b>
          <Choice
            label={tr('Notes visibles sur ton profil')}
            options={
              profile?.sharing === 'reviews' ? Object.values(options) : [options.none, options.all]
            }
            value={options[sharing]}
            onChange={(value) =>
              setSharing(
                (Object.keys(options) as Member['sharing'][]).find((k) => options[k] === value) ??
                  'none',
              )
            }
          />
          {sharing === 'reviews' && (
            <small>
              {tr(
                'Seules les notes déjà associées à tes avis publics sont visibles. Les nouvelles restent masquées sur ton profil.',
              )}
            </small>
          )}
          <small>{tr('Tes notes privées et ta liste restent confidentielles.')}</small>
        </div>
      )}
      {error && <p role="alert">{tr(error)}</p>}
      <div className="actions">
        {close && (
          <Button onClick={close} disabled={busy}>
            {tr('Annuler')}
          </Button>
        )}
        <Button
          type="submit"
          disabled={!valid}
          busy={busy ? tr('Enregistrement…') : undefined}
          variant="primary"
        >
          {tr('Enregistrer')}
        </Button>
      </div>
    </form>
  )
}

function Profile({ account, signIn, handle }: { handle?: string } & SocialProps) {
  const { local, tr } = useLocale()
  const [tab, setTab] = useState('ratings')
  const [filter, setFilter] = useState('all')
  const [edit, setEdit] = useState(false)
  const state = useSocial<Rating | Message>(
    account,
    'profile',
    { handle, section: tab === 'ratings' ? filter : tab },
    !!handle || !!account.user,
  )
  const [last, setLast] = useState<Member>()
  const fresh = state.data?.profile
  useEffect(() => {
    if (fresh !== undefined) setLast(fresh ?? undefined)
  }, [fresh])
  const member = fresh === undefined ? last : fresh
  const back = (
    <a href={local('/community')} className="socialLink">
      <ArrowLeft />
      {tr('Communauté')}
    </a>
  )
  if (!handle && !account.authPending && !account.user)
    return (
      <main className="wrap socialHub">
        {back}
        <EmptyState
          kind="saved"
          title={tr('Mon profil')}
          actions={
            <Button variant="primary" onClick={signIn}>
              <UserRound />
              {tr('Connexion')}
            </Button>
          }
        >
          {tr('Choisis ton pseudo et les notes que tu souhaites partager.')}
        </EmptyState>
      </main>
    )
  if (!member && (!state.data || handle))
    return (
      <main className="wrap socialHub">
        {back}
        {state.data ? (
          <EmptyState kind="search" title={tr('Profil indisponible')}>
            {tr('Ce profil est privé ou introuvable.')}
          </EmptyState>
        ) : (
          <PageEnd state={state} />
        )}
      </main>
    )
  if (!member || edit)
    return (
      <main className="wrap socialHub">
        {back}
        <EditMember
          account={account}
          profile={member}
          close={member ? () => setEdit(false) : undefined}
          saved={() => {
            setEdit(false)
            setLast(undefined)
            state.retry()
          }}
        />
      </main>
    )
  return (
    <main className="wrap socialHub">
      {back}
      <section className="panel publicProfile" data-tone={member.tint}>
        <div className="memberInfo">
          <div className="memberIntro">
            <Avatar person={member} />
            <div>
              <h1>@{member.handle}</h1>
              {!member.listed && (
                <small>
                  <LockKeyhole />
                  {tr('Profil privé')}
                </small>
              )}
              {member.bio && <p dir="auto">{member.bio}</p>}
            </div>
          </div>
          <div className="actions">
            {member.mine &&
              (!handle ? (
                <Button size="sm" onClick={() => setEdit(true)}>
                  <Pencil />
                  {tr('Modifier mon profil')}
                </Button>
              ) : (
                <a className="button" data-size="sm" href={local('/profile')}>
                  <Pencil />
                  {tr('Mon profil')}
                </a>
              ))}
            {member.listed && <CopyLink url={local(memberPath(member.handle))} />}
          </div>
        </div>
        <div className="memberStats">
          <div className="memberStatsTop">
            <div>
              <ChartNoAxesColumn />
              {tr('Notes')}
            </div>
            {!!member.votes && (
              <strong>
                {scoreText(member.average)} <small>/ 10</small>
              </strong>
            )}
          </div>
          <Histogram profile={member} />
          <small>
            {member.titles} {tr(member.titles === 1 ? 'titre' : 'titres')} ·{' '}
            {member.votes - member.titles}{' '}
            {tr(member.votes - member.titles === 1 ? 'épisode' : 'épisodes')}
          </small>
        </div>
      </section>
      <div className="memberTabs">
        <div role="group" aria-label={tr('Profil')}>
          {(
            [
              ['ratings', 'Notes', member.votes],
              ['comments', 'Commentaires', member.comments],
              ...(!handle ? [['private', 'Privés', null]] : []),
            ] as const
          ).map(([v, n, total]) => (
            <button type="button" key={v} aria-pressed={tab === v} onClick={() => setTab(String(v))}>
              {tr(String(n))}
              {total != null && <span>{total}</span>}
            </button>
          ))}
        </div>
        {tab === 'ratings' && !!member.votes && (
          <Segmented
            options={[
              ['all', 'Tout'],
              ['titles', 'Titres'],
              ['episodes', 'Épisodes'],
            ]}
            label={tr('Notes')}
            value={filter}
            onChange={setFilter}
          />
        )}
      </div>
      <div className="profileResults" aria-busy={state.pending}>
        {state.data?.items.length === 0 ? (
          <EmptyState
            compact
            kind={tab === 'ratings' ? 'votes' : 'saved'}
            title={tr(
              tab === 'ratings' ? 'Aucune note à afficher' : 'Aucun commentaire pour le moment.',
            )}
          >
            {tab === 'ratings' && member.mine && !member.votes
              ? tr('Tu peux choisir les notes à partager en modifiant ton profil.')
              : tab === 'private'
                ? tr('Seuls tes commentaires masqués apparaissent ici.')
                : null}
          </EmptyState>
        ) : (
          state.data && (
            <div key={tab + filter} className={tab === 'ratings' ? 'profileRatings' : 'profileComments'}>
              <MediaList items={state.data.items} account={account} onRemove={state.retry} />
            </div>
          )
        )}
        <PageEnd state={state} />
      </div>
    </main>
  )
}
export function Community({ account, path, signIn }: SocialProps & { path: string }) {
  const { tr } = useLocale()
  if (!account.config)
    return (
      <main className="wrap socialHub">
        <EmptyState kind="offline" title={tr('Communauté')}>
          {tr('Connexion indisponible')}
        </EmptyState>
      </main>
    )
  if (account.authPending && path !== '/community')
    return (
      <main className="wrap socialHub">
        <PanelLoading label={tr('Chargement…')} />
      </main>
    )
  return path === '/community' ? (
    <Directory account={account} signIn={signIn} />
  ) : (
    <Profile
      key={[account.user?.id, path].join(':')}
      account={account}
      signIn={signIn}
      handle={path.split('/')[2]}
    />
  )
}

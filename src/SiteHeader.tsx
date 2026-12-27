import { useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  ChartNoAxesColumn,
  ChevronRight,
  CodeXml,
  Clapperboard,
  Columns2,
  Compass,
  CreditCard,
  ChevronLeft,
  FolderDown,
  WifiOff,
  House,
  Menu,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { categoryPath, pageKind } from '../shared/pages.ts'
import type { Kind } from '../shared/model.ts'
import { useLocale } from './Locale.tsx'
import { InstallApp } from './InstallApp.tsx'
import type { Portrait } from '../shared/avatars.ts'
import { Avatar } from './ui/Avatar.tsx'
import { Brand } from './ui/components.tsx'
import { useInstall } from './pwa.ts'

const shortcuts = [
  ['/watchlist', 'Ma liste', Bookmark],
  ['/community', 'Communauté', UsersRound],
  ['/api', 'API & MCP', CodeXml],
  ['/studio', 'Studio de partage', Clapperboard],
] as const

type HeaderProps = {
  path: string
  kind?: Kind
  initial?: string
  portrait?: Portrait
  resolving: boolean
  search: () => void
  account: () => void
}

export function SiteHeader({ path, kind, initial, portrait, resolving, search, account }: HeaderProps) {
  const { local, tr } = useLocale()
  const { installed } = useInstall()
  const [disconnected, setDisconnected] = useState(false)
  const [back, setBack] = useState(false)
  const start = useRef<HTMLDivElement>(null)
  const compact = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [pinned, setPinned] = useState(false)
  const [mac, setMac] = useState(false)
  const [open, setOpen] = useState(false)
  const [tip, setTip] = useState('')
  const category = kind ?? pageKind(path) ?? 'series'
  const sections = [
    [categoryPath(category), 'Explorer', Compass],
    [categoryPath(category, true), 'Classements', ChartNoAxesColumn],
    ['/compare', 'Comparer', Columns2],
  ] as const
  const menu = [
    ['/', 'Accueil', House],
    ...sections,
    shortcuts[0],
    ['/offline', 'Hors ligne', FolderDown],
    ['/workspace', 'Mon espace', UserRound],
    shortcuts[3],
    shortcuts[1],
    shortcuts[2],
    ['/pricing', 'Offres et tarifs', CreditCard],
  ] as const
  const current = (href: string) =>
    path === href || (href === '/community' && (path.startsWith('/members/') || path === '/profile'))
      ? 'page'
      : kind && href === categoryPath(kind)
        ? 'location'
        : undefined

  useEffect(() => {
    function sync() {
      setDisconnected(!navigator.onLine)
      setBack(history.length > 1 && document.referrer.startsWith(location.origin + '/'))
    }
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [])

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform))
    if (!start.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting))
    observer.observe(start.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setTip('')
      if (open) {
        setOpen(false)
        toggle.current?.focus({ preventScroll: true })
      }
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !compact.current?.contains(event.target)) setOpen(false)
    }
    function resize() {
      if (!toggle.current?.getClientRects().length) setOpen(false)
    }
    document.addEventListener('keydown', escape)
    if (open) {
      document.addEventListener('pointerdown', outside)
      document.addEventListener('focusin', outside)
      window.addEventListener('resize', resize)
    }
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', resize)
    }
  }, [open])

  // A parked pointer and keyboard focus may target two different shortcuts.
  const hint = (name: string) => ({
    'data-tip': tip === name || undefined,
    onPointerEnter: () => setTip(name),
    onFocus: () => setTip(name),
  })
  return (
    <>
      <div ref={start} className="navStart" aria-hidden="true" />
      <header className="siteHeader" data-pinned={pinned}>
        <nav className="wrap headerRow" aria-label={tr('Principal')}>
          {installed && back && path !== '/' && (
            <button
              type="button"
              className="appBack"
              aria-label={tr('Retour')}
              onClick={() => history.back()}
            >
              <ChevronLeft />
            </button>
          )}
          <Brand home={path === '/' && !open} />
          <div className="navSections">
            {sections.map(([href, name]) => (
              <a className="navLink" key={href} href={local(href)} aria-current={current(href)}>
                {tr(name)}
              </a>
            ))}
          </div>
          <button
            type="button"
            className="navSearch"
            onClick={search}
            aria-label={tr('Rechercher')}
            aria-keyshortcuts="Control+k Meta+k"
            aria-haspopup="dialog"
          >
            <Search aria-hidden="true" />
            <span>{tr('Rechercher un titre…')}</span>
            <kbd aria-hidden="true">{mac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <div className="navShortcuts">
            {shortcuts.map(([href, name, Icon]) => (
              <a
                className="navLink navIcon"
                key={href}
                href={local(href)}
                aria-current={current(href)}
                aria-label={tr(name)}
                {...hint(name)}
              >
                <Icon aria-hidden="true" />
                <span className="navTip" aria-hidden="true">
                  {tr(name)}
                </span>
              </a>
            ))}
          </div>
          <a className="navLink navPlans" aria-current={current('/pricing')} href={local('/pricing')}>
            {tr('Tarifs')}
          </a>
          <div className="navIdentity" data-label={tr('Connexion')}>
            <button
              type="button"
              data-resolving={resolving}
              disabled={resolving}
              aria-busy={resolving}
              className={initial ? 'navAccount navAvatar' : 'navAccount'}
              aria-label={tr(initial ? 'Mon compte' : 'Connexion')}
              aria-haspopup="dialog"
              onClick={account}
              {...(initial && hint('Mon compte'))}
            >
              {initial ? (
                <>
                  <Avatar person={portrait ?? { handle: initial, tint: 0 }} />
                  <span className="navTip" aria-hidden="true">
                    {tr('Mon compte')}
                  </span>
                </>
              ) : (
                <>
                  <UserRound aria-hidden="true" />
                  <span>{tr('Connexion')}</span>
                </>
              )}
            </button>
          </div>
          <div className="navCompact" ref={compact}>
            <button
              type="button"
              ref={toggle}
              className="navToggle"
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={tr('Menu')}
              onClick={() => setOpen(!open)}
            >
              {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </button>
            <div className="navPanel" id="site-menu" hidden={!open}>
              {open && <InstallApp menu close={() => setOpen(false)} />}
              {open &&
                menu.map(([href, name, Icon]) => (
                  <a
                    key={href}
                    href={local(href)}
                    aria-current={current(href)}
                    onClick={() => setOpen(false)}
                  >
                    <Icon aria-hidden="true" />
                    {tr(name)}
                    <ChevronRight aria-hidden="true" />
                  </a>
                ))}
            </div>
          </div>
        </nav>
      </header>
      {disconnected && (
        <div className="connectionHint" role="status">
          <WifiOff /> {tr('Hors ligne')} <a href={local('/offline')}>{tr('Mes fiches hors ligne')}</a>
        </div>
      )}
      <nav className="appDock" aria-label={tr('Raccourcis')}>
        {([menu[0], sections[0], sections[2], shortcuts[0], shortcuts[3]] as const).map(
          ([href, name, Icon]) => (
            <a key={href} href={local(href)} aria-current={current(href)}>
              <Icon aria-hidden="true" />
              {tr(href === '/studio' ? 'Studio' : name)}
            </a>
          ),
        )}
      </nav>
    </>
  )
}

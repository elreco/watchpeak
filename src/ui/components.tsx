import { useLocale } from '../Locale.tsx'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from 'react'
import { X, type LucideIcon } from 'lucide-react'

export function RepositoryLink() {
  return <a href="https://github.com/elreco/watchpeak">GitHub · AGPL-3.0 ↗</a>
}

export function BrandMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 42 36" fill="currentColor">
      <path d="M1 30 13 9l4.8 8.4L10.6 30Z" />
      <path d="M14 30 27.5 6 41 30h-9.6l-3.9-7.3-3.9 7.3Z" />
    </svg>
  )
}

export function Brand({ home }: { home?: boolean } = {}) {
  const { local, tr } = useLocale()

  return (
    <a
      className="brand"
      aria-label={home == null ? 'Watch Peak' : 'Watch Peak · ' + tr('Accueil')}
      aria-current={home ? 'page' : undefined}
      href={local('/')}
    >
      <BrandMark />
      <span>Watch Peak</span>
    </a>
  )
}

// Reserve the final footprint immediately. Fast operations never flash a spinner,
// and completion never waits for a minimum animation duration.
export function useDelayedFeedback(delay = 180) {
  const [visible, show] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => show(true), delay)
    return () => window.clearTimeout(timer)
  }, [delay])
  return visible
}

export function Loader({ label, compact = false }: { label: string; compact?: boolean }) {
  const visible = useDelayedFeedback()
  return (
    <span className="loader" role="status" data-visible={visible}>
      <img height="24" width="28" src="/brand/animated.svg" alt="" />
      <span className={compact ? 'sr-only' : ''}>{label}</span>
    </span>
  )
}

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  busy?: string
}
export function Button({
  variant = 'secondary',
  size = 'md',
  busy,
  children,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={'button ' + className}
      data-variant={variant}
      data-size={size}
      disabled={disabled || !!busy}
      aria-busy={!!busy}
      {...props}
      aria-label={busy || props['aria-label']}
    >
      <span className="buttonContent" aria-hidden={busy ? true : undefined}>
        {children}
      </span>
      {busy && <Loader label={busy} compact />}
    </button>
  )
}
export function IconButton({ label, ...props }: Omit<ButtonProps, 'className'> & { label: string }) {
  return <Button className="iconOnly" title={label} aria-label={label} {...props} />
}

type FieldProps = Omit<ComponentProps<'input'>, 'size'> & {
  label: string
  hideLabel?: boolean
  icon?: LucideIcon
  hint?: string
  error?: string
  action?: ReactNode
}
export function Field({ label, hideLabel, icon: Icon, hint, error, action, ...props }: FieldProps) {
  const id = useId()
  const inputId = props.id ?? id
  return (
    <div className="field">
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : ''}>
        {label}
      </label>
      <div className="inputWrap" data-invalid={!!error}>
        {Icon && <Icon aria-hidden="true" />}
        <input
          id={inputId}
          aria-invalid={!!error}
          aria-describedby={error || hint ? id + '-message' : undefined}
          {...props}
        />
        {action}
      </div>
      {(error || hint) && (
        <small id={id + '-message'} role={error ? 'alert' : undefined}>
          {error || hint}
        </small>
      )}
    </div>
  )
}

export { Choice } from './Choice.tsx'

export function Segmented({
  value,
  options,
  onChange,
  label,
  filters = false,
}: {
  value: string
  options: readonly (readonly [string, string, LucideIcon?])[]
  onChange: (value: string) => void
  label: string
  filters?: boolean
}) {
  const { tr } = useLocale()

  const track = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = track.current
    if (!root || filters) return
    const active = root.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
    if (!active) {
      delete root.dataset.slider
      return
    }
    const measure = () => {
      root.style.setProperty('--tab-x', active.offsetLeft + 'px')
      root.style.setProperty('--tab-y', active.offsetTop + 'px')
      root.style.setProperty('--tab-w', active.offsetWidth + 'px')
      root.style.setProperty('--tab-h', active.offsetHeight + 'px')
      root.dataset.slider = 'true'
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    for (const child of root.children) observer.observe(child)
    return () => observer.disconnect()
  }, [value, filters])
  return (
    <div role="group" ref={track} aria-label={label} className={filters ? 'filters' : 'switch'}>
      {options.map(([id, text, Icon]) => (
        <button
          type="button"
          key={id}
          aria-label={tr(text)}
          title={tr(text)}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon aria-hidden="true" />}
          <span>{tr(text)}</span>
        </button>
      ))}
    </div>
  )
}

export function Modal({
  close,
  children,
  label,
  wide = false,
  focusInput = true,
}: {
  close: () => void
  children: ReactNode
  label: string
  wide?: boolean
  focusInput?: boolean
}) {
  const { tr } = useLocale()

  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    if (focusInput) node.querySelector<HTMLInputElement>('input:not([readonly])')?.focus()
    return () => node.close()
  }, [focusInput])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={wide ? 'wide' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        {!wide && (
          <div className="close">
            <IconButton variant="ghost" size="sm" label={tr('Fermer')} onClick={close}>
              <X />
            </IconButton>
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}

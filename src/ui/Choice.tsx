import { useLocale } from '../Locale.tsx'
import { Source } from './Source.tsx'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

/** Single select. Focus stays on the trigger, including in the enlarged chart dialog. */
export function Choice({
  value,
  options,
  onChange,
  label,
  disabled,
  hint,
  sources,
  renderOption,
  shortValue,
}: {
  value: string
  options: readonly string[]
  onChange: (value: string) => void
  label: string
  disabled?: boolean
  sources?: boolean
  renderOption?: (value: string) => React.ReactNode
  shortValue?: string
  hint?: (value: string) => string
}) {
  const { tr } = useLocale()

  const display = (name: string) =>
    renderOption ? renderOption(name) : sources ? <Source name={name} /> : tr(name)
  function optionName(name: string) {
    const rendered = renderOption?.(name)
    return typeof rendered === 'string' ? rendered : tr(name)
  }
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const prefix = useRef({ key: '', time: 0 })
  const [index, setIndex] = useState<number | null>(null)
  const open = index !== null
  const active = Math.min(index ?? 0, options.length - 1)
  const selected = Math.max(0, options.indexOf(value))
  const close = () => setIndex(null)
  function pick(i: number) {
    if (options[i] !== undefined) onChange(options[i])
    close()
    trigger.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = trigger.current!,
      list = menu.current!
    const header = el.closest('dialog') ? null : document.querySelector('.siteHeader')
    function position() {
      const box = el.getBoundingClientRect()
      const topEdge = header?.getBoundingClientRect().bottom ?? 0
      const below = innerHeight - box.bottom - 16
      const above = box.top - topEdge - 16
      if (box.bottom <= topEdge || box.top > innerHeight) {
        close()
        return
      }
      const up = below < Math.min(324, list.scrollHeight) && above > below
      const width = Math.min(innerWidth - 24, Math.max(box.width, hint ? 262 : 216))
      Object.assign(list.style, {
        width: width + 'px',
        maxHeight: Math.max(48, Math.min(324, up ? above : below)) + 'px',
        left: Math.max(12, Math.min(innerWidth - width - 12, box.left)) + 'px',
        top: up ? 'auto' : box.bottom + 7 + 'px',
        bottom: up ? innerHeight - box.top + 7 + 'px' : 'auto',
        transformOrigin: up ? 'bottom' : 'top',
      })
    }
    function outside(e: Event) {
      if (!list.contains(e.target as Node) && !el.contains(e.target as Node)) close()
    }
    position()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('resize', position)
    document.addEventListener('scroll', position, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', position, true)
    }
  }, [open, options.length, !!hint])
  useLayoutEffect(() => {
    if (!open) return
    const list = menu.current!
    const item = list.querySelector<HTMLElement>('[data-highlight="true"]')
    if (!item) return
    if (item.offsetTop < list.scrollTop + 5) list.scrollTop = item.offsetTop - 5
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight - 5)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 5
  }, [open, active])
  function keys(e: KeyboardEvent<HTMLButtonElement>) {
    const k = e.key
    if (k === 'Tab') {
      close()
      return
    }
    if (e.altKey && (k === 'ArrowDown' || k === 'ArrowUp')) {
      e.preventDefault()
      if (k === 'ArrowDown') setIndex(selected)
      else close()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (k === 'Escape' && open) close()
    else if (k === 'Enter' || k === ' ') {
      if (open) pick(active)
      else setIndex(selected)
    } else if (k === 'ArrowDown' || k === 'ArrowUp')
      setIndex(
        open ? (active + (k === 'ArrowDown' ? 1 : -1) + options.length) % options.length : selected,
      )
    else if (k === 'Home') setIndex(0)
    else if (k === 'End') setIndex(options.length - 1)
    else if (k.length === 1) {
      const now = Date.now()
      const key = (now - prefix.current.time < 700 ? prefix.current.key : '') + k.toLowerCase()
      prefix.current = { key, time: now }
      const i = options.findIndex((s) => optionName(s).toLowerCase().startsWith(key))
      if (i >= 0) setIndex(i)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <span className="choice">
      <button
        type="button"
        className="choiceTrigger"
        role="combobox"
        disabled={disabled || !options.length}
        aria-label={label}
        aria-description={optionName(value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        ref={trigger}
        onKeyDown={keys}
        onClick={() => (open ? close() : setIndex(selected))}
      >
        {shortValue ? (
          <>
            <span className="choiceFull">{display(value)}</span>
            <span className="choiceShort">{shortValue}</span>
          </>
        ) : (
          display(value)
        )}
        <ChevronDown aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            className="choiceMenu"
            id={id}
            role="listbox"
            aria-label={label}
            ref={menu}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setIndex(selected)
            }}
          >
            <small aria-hidden="true">{label}</small>
            {options.map((option, i) => (
              <div
                id={id + '-' + i}
                key={option}
                role="option"
                aria-label={optionName(option)}
                aria-description={hint?.(option)}
                aria-selected={value === option}
                data-highlight={active === i}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') setIndex(i)
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                <span>{display(option)}</span>
                {hint && <span className="choiceHint">{hint(option)}</span>}
                {value === option ? <Check aria-hidden="true" /> : <i aria-hidden="true" />}
              </div>
            ))}
          </div>,
          trigger.current?.closest('dialog') ?? document.body,
        )}
    </span>
  )
}

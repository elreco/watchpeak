import type { ComponentPropsWithoutRef } from 'react'
import { scoreText } from '../../shared/model.ts'
import { useLocale } from '../Locale.tsx'
import { scale } from './scale.ts'

type Props = {
  value: number | null | undefined
  className?: string
}

function tileProps({ value, className }: Props) {
  const { fill, ink } = scale(value)
  return {
    className: className ? 'ratingTile ' + className : 'ratingTile',
    style: { backgroundColor: fill, color: ink },
    'data-empty': value == null,
  }
}

export function RatingTile({
  value,
  className,
  title,
  overlay,
}: Props & { title?: string; overlay?: boolean }) {
  const { tr } = useLocale()
  return (
    <span {...tileProps({ value, className })} title={title} data-overlay={overlay}>
      {title && <span className="sr-only">{title} · </span>}
      <span className="ratingValue" aria-hidden={value == null}>
        {scoreText(value)}
      </span>
      <span className="sr-only">{value == null ? tr('Sans note') : ' ' + tr('sur 10')}</span>
    </span>
  )
}

type ButtonProps = Props & { choice?: boolean } & Omit<
    ComponentPropsWithoutRef<'button'>,
    'value' | 'children' | 'style'
  >

export function RatingButton({ value, className, choice, ...props }: ButtonProps) {
  return (
    <button type="button" {...props} {...tileProps({ value, className })}>
      <span className="ratingValue">{choice ? value : scoreText(value)}</span>
    </button>
  )
}

export function RatingChoices({
  value,
  disabled,
  onSelect,
}: {
  value: number | null | undefined
  disabled?: boolean
  onSelect: (score: number) => void
}) {
  const { tr } = useLocale()
  return (
    <div className="numbers" role="group" aria-label={tr('Ta note sur 10')}>
      {Array.from({ length: 10 }, (_, i) => (
        <RatingButton
          key={i}
          value={i + 1}
          choice
          disabled={disabled}
          aria-pressed={i + 1 === value}
          onClick={() => onSelect(i + 1)}
        />
      ))}
    </div>
  )
}

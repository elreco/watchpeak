import { useId } from 'react'

// Draw the six places on the same baseline. The right edge of the glyph
// continues behind the still, so the counters and stems sit left of it.
const digits = [
  'M6 38 49 6H86V158H44V52L6 78Z',
  'M5 57C5 23 25 4 57 4C88 4 106 21 106 48C106 70 95 83 74 101L44 126H106V158H6V130C6 121 11 113 20 105L56 73C64 65 69 57 69 49C69 40 64 35 55 35C45 35 40 43 40 57Z',
  'M8 6H103V34L70 63C95 64 108 81 108 105C108 139 87 160 54 160C22 160 4 141 4 109H41C41 121 46 128 56 128C66 128 71 120 71 108C71 95 63 89 50 89H31V66L64 37H8Z',
  'M4 98 48 6H95V98H109V129H95V158H58V129H4ZM37 98H59V47Z',
  'M11 6H103V37H42L40 63C46 58 54 55 65 55C93 55 108 73 108 105C108 140 87 160 55 160C24 160 4 142 4 113H41C41 122 47 129 56 129C67 129 72 120 72 106C72 92 66 84 56 84C48 84 43 88 40 94L6 91Z',
  'M103 47H67C66 39 61 34 54 34C43 34 39 44 39 65V71C45 62 54 57 68 57C93 57 108 75 108 105C108 139 87 160 56 160C22 160 5 137 5 97V70C5 26 23 4 55 4C84 4 101 20 103 47ZM41 108C41 122 46 130 56 130C66 130 71 122 71 108C71 95 66 87 56 87C46 87 41 95 41 108Z',
]
export const peakLimit = digits.length

export function PeakRank({ index }: { index: number }) {
  const id = useId()
  return (
    <svg aria-hidden="true" className="peakRank" viewBox="0 0 112 164" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id + '-fill'} x2="0.35" y2="1">
          <stop stopColor="#483c73" />
          <stop offset="0.55" stopColor="#25213d" />
          <stop offset="1" stopColor="var(--surface)" />
        </linearGradient>
        <linearGradient id={id + '-edge'} x2="0.2" y2="1">
          <stop stopColor="var(--primary-hover)" />
          <stop offset="0.47" stopColor="var(--primary-press)" />
          <stop offset="1" stopColor="#514883" />
        </linearGradient>
      </defs>
      <path
        d={digits[index]}
        fillRule="evenodd"
        fill={'url(#' + id + '-fill)'}
        stroke={'url(#' + id + '-edge)'}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

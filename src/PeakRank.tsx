import { useId } from 'react'

// All ten glyphs share a baseline. Keep their counters and stems legible
// when the right edge runs under an episode still or a portrait poster.
const digits = [
  'M56 4C90 4 107 27 107 69V95C107 137 90 160 56 160C22 160 5 137 5 95V69C5 27 22 4 56 4ZM56 36C45 36 42 46 42 68V96C42 118 45 128 56 128C67 128 70 118 70 96V68C70 46 67 36 56 36Z',
  'M6 38 49 6H86V158H44V52L6 78Z',
  'M5 57C5 23 25 4 57 4C88 4 106 21 106 48C106 70 95 83 74 101L44 126H106V158H6V130C6 121 11 113 20 105L56 73C64 65 69 57 69 49C69 40 64 35 55 35C45 35 40 43 40 57Z',
  'M8 6H103V34L70 63C95 64 108 81 108 105C108 139 87 160 54 160C22 160 4 141 4 109H41C41 121 46 128 56 128C66 128 71 120 71 108C71 95 63 89 50 89H31V66L64 37H8Z',
  'M4 98 48 6H95V98H109V129H95V158H58V129H4ZM37 98H59V47Z',
  'M11 6H103V37H42L40 63C46 58 54 55 65 55C93 55 108 73 108 105C108 140 87 160 55 160C24 160 4 142 4 113H41C41 122 47 129 56 129C67 129 72 120 72 106C72 92 66 84 56 84C48 84 43 88 40 94L6 91Z',
  'M103 47H67C66 39 61 34 54 34C43 34 39 44 39 65V71C45 62 54 57 68 57C93 57 108 75 108 105C108 139 87 160 56 160C22 160 5 137 5 97V70C5 26 23 4 55 4C84 4 101 20 103 47ZM41 108C41 122 46 130 56 130C66 130 71 122 71 108C71 95 66 87 56 87C46 87 41 95 41 108Z',
  'M5 6H106V35C79 72 62 114 60 158H18C21 116 38 72 67 39H5Z',
  'M56 4C86 4 103 20 103 46C103 61 96 72 85 77C100 83 108 95 108 113C108 143 88 160 56 160C24 160 4 143 4 113C4 95 12 83 27 77C16 72 9 61 9 46C9 20 26 4 56 4ZM56 33C47 33 43 40 43 50C43 60 47 66 56 66C65 66 69 60 69 50C69 40 65 33 56 33ZM56 93C46 93 41 100 41 112C41 124 46 130 56 130C66 130 71 124 71 112C71 100 66 93 56 93Z',
  'M9 117H45C46 125 51 130 58 130C69 130 73 120 73 99V93C67 102 58 107 44 107C19 107 4 89 4 59C4 25 25 4 56 4C90 4 107 27 107 67V94C107 138 89 160 57 160C28 160 11 144 9 117ZM71 56C71 42 66 34 56 34C46 34 41 42 41 56C41 69 46 77 56 77C66 77 71 69 71 56Z',
]

export function PeakRank({ rank }: { rank: number }) {
  const id = useId()
  const double = rank >= 10
  return (
    <svg
      aria-hidden="true"
      className="peakRank"
      data-digits={double ? 2 : 1}
      viewBox={double ? '0 0 180 164' : '0 0 112 164'}
      preserveAspectRatio="none"
    >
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
      <g
        fillRule="evenodd"
        fill={'url(#' + id + '-fill)'}
        stroke={'url(#' + id + '-edge)'}
        strokeWidth={double ? 3.6 : 2.6}
        strokeLinejoin="round"
      >
        {double && (
          <path
            d={digits[Math.floor(rank / 10)]}
            transform={rank === 11 ? 'scale(.76 1)' : 'scale(.68 1)'}
          />
        )}
        <path
          d={digits[rank % 10]}
          transform={
            rank === 11 ? 'translate(76 0) scale(.86 1)' : double ? 'translate(68 0)' : undefined
          }
        />
      </g>
    </svg>
  )
}

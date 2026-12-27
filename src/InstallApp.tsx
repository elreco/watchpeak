import { ChevronRight, Smartphone } from 'lucide-react'
import { useLocale } from './Locale.tsx'
import { requestInstall, useInstall } from './pwa.ts'

export function InstallApp({ menu, close }: { menu?: boolean; close?: () => void }) {
  const { local, tr } = useLocale()
  const { installed, prompt } = useInstall()
  if (installed) return null
  const guide = local('/install')
  return (
    <a
      className="installLink"
      href={guide}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return
        close?.()
        if (!prompt) return
        event.preventDefault()
        void requestInstall().catch(() => location.assign(guide))
      }}
    >
      <Smartphone aria-hidden="true" />
      {tr('Installer Watch Peak')}
      {menu && <ChevronRight aria-hidden="true" />}
    </a>
  )
}

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Download, FolderDown, RefreshCw, Trash2 } from 'lucide-react'
import type { Title } from '../shared/model.ts'
import { readCopy, removeCopy, storeCopy } from './device.ts'
import { useLocale } from './Locale.tsx'
import { Button, Modal } from './ui/components.tsx'

export function SaveOffline({ title }: { title: Title }) {
  const { local, tr } = useLocale()
  const [stored, setStored] = useState(false)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    function check() {
      try {
        setStored(!!readCopy(localStorage, title.id))
      } catch {
        setStored(false)
      }
    }
    check()
    window.addEventListener('storage', check)
    return () => window.removeEventListener('storage', check)
  }, [title.id])
  const label = tr(stored ? 'Disponible hors ligne' : 'Garder hors ligne')
  async function save() {
    setPending(true)
    try {
      if (!import.meta.env.PROD || !('serviceWorker' in navigator)) throw Error()
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
      ])
      if (!registration?.active) throw Error()
    } catch {
      setPending(false)
      setMessage('Le mode hors ligne est indisponible dans ce navigateur.')
      return
    }
    try {
      storeCopy(localStorage, title)
      setStored(true)
      setMessage('Notes enregistrées sur cet appareil.')
    } catch {
      setMessage('Enregistrement impossible. Vérifie le stockage disponible sur cet appareil.')
    }
    setPending(false)
  }
  function remove() {
    try {
      removeCopy(localStorage, title.id)
      setStored(false)
      setMessage('Copie supprimée.')
    } catch {
      setMessage('Impossible de supprimer la copie.')
    }
  }
  return (
    <>
      <Button
        className="iconOnly saveForLater"
        title={label}
        aria-label={label}
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setMessage('')
          setOpen(true)
        }}
      >
        {stored ? <Check color="var(--success)" /> : <Download />}
        <span>{tr('Hors ligne')}</span>
      </Button>
      {open &&
        createPortal(
          <Modal label={label} close={() => setOpen(false)}>
            <h2>{title.name}</h2>
            <p>
              {tr(
                'Les notes publiques et la grille restent lisibles sur cet appareil, même après déconnexion du compte. Cette copie est indépendante de ta liste.',
              )}
            </p>
            <div className="actions">
              <Button
                variant="primary"
                busy={pending ? tr('Enregistrement…') : undefined}
                onClick={save}
              >
                {stored ? <RefreshCw /> : <Download />}
                {stored ? tr('Mettre à jour la copie') : label}
              </Button>
              {stored && (
                <Button variant="ghost" disabled={pending} onClick={remove}>
                  <Trash2 />
                  {tr('Supprimer la copie')}
                </Button>
              )}
            </div>
            {message && <p role="status">{tr(message)}</p>}
            <a className="deviceLink" href={local('/offline')}>
              <FolderDown />
              {tr('Mes fiches hors ligne')}
            </a>
          </Modal>,
          document.body,
        )}
    </>
  )
}

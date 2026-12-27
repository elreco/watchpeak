import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BatteryFull,
  Check,
  CircleCheck,
  Download,
  EllipsisVertical,
  FolderDown,
  Globe,
  House,
  MonitorDown,
  PlusSquare,
  ScanLine,
  Share,
  Signal,
  Smartphone,
  Wifi,
} from 'lucide-react'
import { useLocale } from './Locale.tsx'
import { Button, Segmented } from './ui/components.tsx'
import { requestInstall, useInstall } from './pwa.ts'

const platforms = [
  ['ios', 'iPhone / iPad'],
  ['android', 'Android'],
  ['desktop', 'Ordinateur'],
] as const
type Platform = (typeof platforms)[number][0]

const guides = {
  ios: [
    [Share, 'Dans Safari, ouvre le menu puis touche « Partager ».'],
    [PlusSquare, 'Choisis « Sur l’écran d’accueil ».'],
    [Check, 'Active « Ouvrir comme app web » si proposé, puis touche « Ajouter ».'],
  ],
  android: [
    [EllipsisVertical, 'Dans Chrome, ouvre le menu en haut à droite.'],
    [Smartphone, 'Choisis « Installer et créer un raccourci » ou « Ajouter à l’écran d’accueil ».'],
    [Check, 'Touche « Installer » pour confirmer.'],
  ],
  desktop: [
    [MonitorDown, 'Dans Chrome ou Edge, clique sur l’icône d’installation dans la barre d’adresse.'],
    [Download, 'Confirme avec « Installer ».'],
    [Globe, 'Sur Mac avec Safari, choisis Fichier puis « Ajouter au Dock ».'],
  ],
} as const

function Preview() {
  const { local, tr } = useLocale()
  return (
    <div className="appPreview">
      <div className="previewPhone" aria-hidden="true">
        <div className="previewScreen">
          <div className="previewStatus">
            <b>9:41</b>
            <i />
            <Signal />
            <Wifi />
            <BatteryFull />
          </div>
          <div className="previewIcon">
            <img src="/apple-touch-icon.png" alt="" width="90" height="90" />
            <b>Watch Peak</b>
          </div>
          <i className="swipeHandle" />
        </div>
      </div>
      <div className="installQR">
        <img
          src={local('/brand/install.svg')}
          width="132"
          height="132"
          alt={tr('Code QR vers ce guide')}
        />
        <span>
          <ScanLine />
          {tr('Scanner avec ton téléphone')}
        </span>
      </div>
    </div>
  )
}

export function Install() {
  const { tr, local } = useLocale()
  const { installed, prompt } = useInstall()
  const [device, setDevice] = useState<Platform>('desktop')
  const [tab, setTab] = useState<Platform>()
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const ua = navigator.userAgent
    setDevice(
      /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)
        ? 'ios'
        : /Android/.test(ua)
          ? 'android'
          : 'desktop',
    )
  }, [])
  const platform = tab ?? device
  async function install() {
    try {
      const result = await requestInstall()
      setNotice(result === 'accepted' ? 'Installation en cours…' : 'Installation annulée.')
    } catch {
      setNotice('Suis les étapes ci-dessous pour installer Watch Peak.')
    }
  }
  return (
    <main className="wrap installPage">
      <div className="installGuide">
        <div className="installEyebrow">
          <Smartphone />
          {tr('Application web')}
        </div>
        <h1>{tr(installed ? 'Watch Peak est installé' : 'Installer Watch Peak')}</h1>
        <p>
          {tr(
            'Retrouve ta liste, compare les titres et consulte tes grilles de notes directement depuis ton écran d’accueil.',
          )}
        </p>
        {installed ? (
          <a className="button" data-variant="primary" href={local('/')}>
            <House />
            {tr('Accueil')}
            <ArrowRight />
          </a>
        ) : (
          <>
            {prompt && platform === device && (
              <Button variant="primary" size="lg" onClick={install}>
                <Download />
                {tr('Installer sur cet appareil')}
              </Button>
            )}
            {notice && platform === device && <p role="status">{tr(notice)}</p>}
            <Segmented
              label={tr('Appareil')}
              value={platform}
              options={platforms}
              onChange={(next) => setTab(next as Platform)}
            />
            <ol className="installSteps" key={platform}>
              {guides[platform].map(([Icon, text]) => (
                <li key={text}>
                  <span>
                    <Icon aria-hidden="true" />
                  </span>
                  {tr(text)}
                </li>
              ))}
            </ol>
          </>
        )}
        <div className="installOffline">
          {installed ? <CircleCheck /> : <FolderDown />}
          <div>
            <a href={local('/offline')}>
              {tr('Mes fiches hors ligne')} <ArrowRight />
            </a>
            <p>
              {tr(
                'Sur une fiche, touche le bouton de téléchargement près des sources pour garder les notes sur cet appareil.',
              )}
            </p>
          </div>
        </div>
      </div>
      <Preview />
    </main>
  )
}

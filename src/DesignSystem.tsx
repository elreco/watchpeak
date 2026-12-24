import { useEffect, useState } from 'react'
import {
  Bookmark,
  ChartNoAxesCombined,
  Check,
  Grid2X2,
  List,
  Mail,
  Search,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { Brand, Button, Choice, Field, IconButton, Loader, Modal, Segmented } from './ui/components.tsx'
import { CollectionLoading, EmptyState, TitleLoading } from './ui/feedback.tsx'
import { bands, scale } from './ui/scale.ts'
import { Legend } from './Charts.tsx'
import { Score } from './Hero.tsx'
import './design-system.css'

const palette = [
  ['primary', 'Action'],
  ['secondary', 'Secondaire'],
  ['canvas', 'Fond'],
  ['surface', 'Surface'],
  ['raised', 'Relief'],
  ['edge', 'Contour'],
  ['muted', 'Texte secondaire'],
  ['text', 'Texte'],
  ['success', 'Succès'],
  ['error', 'Erreur'],
]
const states = {
  saved: [
    'Ta liste est vide',
    'Ajoute un titre à ta liste pour le retrouver ici.',
    'Explorer les titres',
  ],
  search: [
    'Aucun résultat',
    'Essaie un titre plus court ou sa version originale.',
    'Effacer la recherche',
  ],
  votes: [
    'Aucune note pour ce titre',
    'Ton vote peut lancer la moyenne Watch Peak.',
    'Donner la première note',
  ],
  offline: [
    'Recherche interrompue',
    'Ta recherche est conservée. Relance-la quand la connexion revient.',
    'Réessayer',
  ],
  sent: [
    'Vérifie ta boîte mail',
    'Ouvre le lien reçu sur cet appareil pour te connecter.',
    'Changer d’adresse',
  ],
} as const
function DemoAction() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!step) return
    const timeout = setTimeout(() => setStep(step === 1 ? 2 : 0), 1600)
    return () => clearTimeout(timeout)
  }, [step])
  return (
    <Button
      variant="primary"
      busy={step === 1 ? 'Enregistrement…' : undefined}
      onClick={() => setStep(1)}
    >
      {step === 2 ? <Check /> : <Star />}
      {step === 2 ? 'Enregistré' : 'Enregistrer'}
    </Button>
  )
}
export default function DesignSystem() {
  const [dialog, setDialog] = useState(false)
  const [saved, setSaved] = useState(false)
  const [query, setQuery] = useState('')
  const [email, setEmail] = useState('alex@')
  const [view, setView] = useState('grid')
  const [loading, setLoading] = useState('search')
  const [source, setSource] = useState('Toutes les sources')
  const [state, setState] = useState<keyof typeof states>('saved')
  const [heading, text, action] = states[state]
  const [preview, setPreview] = useState(false)
  return (
    <>
      <h1>Design system</h1>
      <p>
        Les composants de Watch Peak en situation. Les actions de cette page sont simulées et ne
        modifient pas ton compte.
      </p>
      <div className="library">
        <section className="panel">
          <h2>Identité et mouvement</h2>
          <div className="specimens">
            <Brand />
            <Loader label="Chargement des notes…" />
            <a href="/brand/animated.svg" download="watchpeak.svg">
              Télécharger le SVG animé
            </a>
          </div>
          <p>
            Survole le logo ou utilise la touche Tab. Si les animations sont réduites sur ton appareil,
            les sommets restent fixes.
          </p>
        </section>
        <section className="panel">
          <h2>Typographie</h2>
          <div className="typeSamples">
            <small>Peak Display · Titres et affiches · 800</small>
            <div className="displayTitle">Breaking Bad</div>
            <small>Peak Display · Sections · 720</small>
            <h2>Épisodes les mieux notés</h2>
            <small>Peak Display · Chiffres tabulaires · 750</small>
            <div className="specimenScores">6.4 &nbsp; 7.8 &nbsp; 8.5 &nbsp; 9.0 &nbsp; 10</div>
            <small>Figtree · Texte et commandes</small>
            <p>Compare les notes de chaque épisode sur les différentes plateformes.</p>
          </div>
        </section>
        <section className="panel">
          <h2>Palette</h2>
          <div className="swatches">
            {palette.map(([key, name]) => (
              <div key={key}>
                <i style={{ background: 'var(--' + key + ')' }} />
                <b>{name}</b>
                <small>
                  {getComputedStyle(document.documentElement)
                    .getPropertyValue('--' + key)
                    .trim()}
                </small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>Notes</h2>
          <div className="specimens">
            <Score value={8.6} />
            <div className="sampleHeat">
              {bands.map(([n]) => (
                <b
                  className="ratingTile tile"
                  key={n}
                  style={{ color: scale(n).ink, backgroundColor: scale(n).fill }}
                >
                  {n || 5.2}
                </b>
              ))}
              <b className="ratingTile blank" aria-label="Épisode inexistant" />
              <b className="ratingTile tile" data-empty="true" style={{ backgroundColor: scale().fill }}>
                —
              </b>
            </div>
          </div>
          <Legend />
        </section>
        <section className="panel">
          <h2>Boutons et sélecteurs</h2>
          <div className="actions">
            <DemoAction />
            <Button aria-pressed={saved} onClick={() => setSaved(!saved)}>
              {saved ? <Check /> : <Bookmark />}Ma liste
            </Button>
            <IconButton label="Partager" onClick={() => setDialog(true)}>
              <Share2 />
            </IconButton>
            <Button variant="ghost" onClick={() => setDialog(true)}>
              Ouvrir la fenêtre
            </Button>
            <Button variant="danger" disabled={!saved} onClick={() => setSaved(false)}>
              <Trash2 />
              Retirer
            </Button>
            <Button disabled>Indisponible</Button>
          </div>
          <div className="actions">
            <Segmented
              label="Vue"
              options={[
                ['grid', 'Grille', Grid2X2],
                ['chart', 'Courbe', ChartNoAxesCombined],
                ['list', 'Liste', List],
              ]}
              value={view}
              onChange={setView}
            />
            <Choice
              sources
              label="Source"
              value={source}
              onChange={setSource}
              options={['Toutes les sources', 'IMDb', 'TVmaze', 'Watch Peak']}
            />
          </div>
          {dialog && (
            <Modal label="Partage" close={() => setDialog(false)}>
              <h2>Partager la bibliothèque</h2>
              <Field
                label="Lien public"
                readOnly
                value={location.href}
                onFocus={(e) => e.target.select()}
              />
              <Button onClick={() => setDialog(false)}>Fermer la fenêtre</Button>
            </Modal>
          )}
        </section>
        <section className="panel">
          <h2>Champs</h2>
          <div className="fieldSamples">
            <Field
              type="search"
              label="Recherche"
              icon={Search}
              placeholder="Rechercher un titre…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              action={
                query && (
                  <IconButton size="sm" label="Effacer" variant="ghost" onClick={() => setQuery('')}>
                    <X />
                  </IconButton>
                )
              }
              hint="Deux caractères minimum."
            />
            <Field
              type="email"
              icon={Mail}
              label="Adresse e-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={
                /^[^@ ]+@[^@ ]+$/.test(email) ? undefined : 'Vérifie le format de ton adresse e-mail.'
              }
            />
            <Field label="Lien en lecture seule" value="watchpeak.app" readOnly />
            <Field label="Champ désactivé" placeholder="Indisponible" disabled />
          </div>
        </section>
        <section className="panel">
          <h2>Chargements</h2>
          <Segmented
            filters
            label="Chargement"
            value={loading}
            onChange={setLoading}
            options={[
              ['search', 'Recherche'],
              ['shelf', 'Catalogue'],
              ['title', 'Fiche'],
            ]}
          />
          {loading === 'title' ? (
            <TitleLoading />
          ) : (
            <CollectionLoading rows={loading === 'search'} search={loading === 'search'} />
          )}
        </section>
        <section className="panel">
          <h2>États vides et confirmations</h2>
          <Segmented
            filters
            label="État"
            value={state}
            onChange={(s) => setState(s as keyof typeof states)}
            options={[
              ['saved', 'Favoris'],
              ['search', 'Recherche'],
              ['votes', 'Notes'],
              ['offline', 'Erreur'],
              ['sent', 'E-mail'],
            ]}
          />
          <EmptyState
            kind={state}
            title={heading}
            actions={
              <Button variant="primary" onClick={() => setPreview(true)}>
                {action}
              </Button>
            }
          >
            {text}
          </EmptyState>
          {preview && (
            <Modal close={() => setPreview(false)} label="Aperçu de l’action">
              <h2>{action}</h2>
              <p>
                Cette action est simulée dans la bibliothèque. Tu peux tester le parcours complet sur une
                fiche.
              </p>
              <Button onClick={() => setPreview(false)}>Retour aux exemples</Button>
            </Modal>
          )}
        </section>
      </div>
    </>
  )
}

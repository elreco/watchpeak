import { LanguagePicker } from './LanguagePicker.tsx'
import { useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import { ArrowRight, ChevronRight, CodeXml } from 'lucide-react'
import { categoryPath, kinds, overview } from '../shared/pages.ts'
import { type Title, labels } from '../shared/model.ts'
import { Brand, RepositoryLink } from './ui/components.tsx'
import { Legend } from './Charts.tsx'

export function TitleOverview({ title }: { title: Title }) {
  const { tr, local, locale, tag } = useLocale()

  return (
    <section className="recap">
      <h2>
        {title.name} {tr('en chiffres')}
      </h2>
      <p>{overview(title, locale)}</p>
      <p className="provenance">
        {!title.cached && (
          <>
            {tr('Relevé du')}{' '}
            <time dateTime={title.fetchedAt}>
              {new Date(title.fetchedAt).toLocaleDateString(tag, { timeZone: 'UTC' })}
            </time>{' '}
            ·{' '}
          </>
        )}
        <a href={local('/methode')}>{tr('Méthode de calcul')}</a> ·{' '}
        <a href={local(categoryPath(title.kind, true))}>
          {tr('Classement')} {tr(labels[title.kind])}
        </a>
      </p>
    </section>
  )
}
export function Method() {
  const { tr, local } = useLocale()

  return (
    <main className="wrap page docs methodPage">
      <div className="crumbs">
        <a href={local('/')}>{tr('Accueil')}</a>
        <ChevronRight />
        {tr('Sources et méthode')}
      </div>
      <h1>{tr('Comment lire les notes de Watch Peak ?')}</h1>
      <p>
        {tr(
          'Watch Peak regroupe les notes de séries, de films, de jeux vidéo et d’animés. Chaque fiche permet de retrouver les plateformes utilisées, leurs notes d’origine et le nombre de votes lorsqu’il est disponible.',
        )}
      </p>
      <h2>{tr('Comment est calculé le score global ?')}</h2>
      <p>
        {tr(
          'Chaque note est ramenée sur 10. Chaque plateforme compte une fois et a le même poids, quel que soit le nombre de votes.',
        )}
      </p>
      <div className="panel worked">
        <strong>{tr('Exemple de calcul')}</strong>
        <p>
          {tr(
            'Une plateforme donne 8/10 et une autre 90/100. La seconde note correspond à 9/10. La moyenne des deux vaut',
          )}{' '}
          <b>8,5/10</b>.
        </p>
      </div>
      <h2>{tr('Pourquoi certains pourcentages sont-ils à part ?')}</h2>
      <p>
        {tr(
          'Sur Steam, 90 % d’avis positifs signifie que neuf avis sur dix recommandent le jeu. Ce pourcentage reste à part. Sur RAWG, une note de 4 sur 5 compte pour 8 sur 10 dans le score global.',
        )}
      </p>
      <p>
        {tr(
          'IGDB distingue les joueurs et la presse. Seule la moyenne des joueurs entre dans le score global. Les deux notes sont converties de 100 à 10.',
        )}
      </p>
      <h2>{tr('Que montre la heatmap des épisodes ?')}</h2>
      <p>
        {tr(
          'Chaque case correspond à un épisode. Les couleurs suivent la note affichée au dixième. Un tiret indique une note manquante. Les cases vides marquent la fin d’une saison. Sur téléphone, les saisons passent en colonnes. Le bouton « Inverser les axes » échange les lignes et les colonnes.',
        )}
      </p>
      <Legend />
      <p>
        {tr(
          'La moyenne d’une saison utilise les épisodes notés et ignore les absences. Le titre a sa propre note. Un spectateur peut aimer la série entière sans noter chaque épisode.',
        )}
      </p>
      <a className="exampleLink" href={local('/titre/series-tt0903747?season=5')}>
        {tr('Explorer la saison 5 de Breaking Bad')} <ArrowRight />
      </a>
      <h2>{tr('Comment interpréter les statistiques ?')}</h2>
      <p>
        {tr(
          'La médiane partage les notes ordonnées en deux moitiés. L’écart-type indique leur dispersion. Deux saisons peuvent avoir la même moyenne et des profils très différents si l’une alterne des épisodes excellents et décevants.',
        )}
      </p>
      <p>
        {tr(
          'Les séries consécutives et les variations s’arrêtent à chaque changement de saison ou épisode manquant. Les classements portent sur la sélection éditoriale de Watch Peak. Ils évoluent avec les sources disponibles et ne constituent pas un classement universel.',
        )}
      </p>
      <h2>{tr('D’où viennent les notes ?')}</h2>
      <p>
        {tr(
          'Watch Peak lit les notes directement auprès des plateformes et calcule la moyenne de sa communauté à partir des votes des membres. Un lien sans note ouvre la fiche ou la recherche sur la plateforme. Il ne change pas la moyenne.',
        )}
      </p>
      <p>
        {tr('Films et séries ·')}{' '}
        <a href="https://www.imdb.com/">
          <Source name="IMDb" />
        </a>
        ,{' '}
        <a href="https://www.themoviedb.org/">
          <Source name="TMDB" />
        </a>
        ,{' '}
        <a href="https://trakt.tv/">
          <Source name="Trakt" />
        </a>
        ,{' '}
        <a href="https://www.tvmaze.com/api">
          <Source name="TVmaze" />
        </a>
        .
      </p>
      <p>
        {tr('Jeux vidéo ·')}{' '}
        <a href="https://store.steampowered.com/">
          <Source name="Steam" />
        </a>
        ,{' '}
        <a href="https://www.igdb.com/">
          <Source name="IGDB" />
        </a>
        ,{' '}
        <a href="https://rawg.io/">
          <Source name="RAWG" />
        </a>
        {tr('. Animés ·')}{' '}
        <a href="https://anilist.co/">
          <Source name="AniList" />
        </a>
        ,{' '}
        <a href="https://kitsu.app/">
          <Source name="Kitsu" />
        </a>
        .
      </p>
      <p>
        {tr('Les données TVmaze sont adaptées sous licence')}{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        {tr(
          '. Watch Peak est indépendant des plateformes. This product uses the TMDB API but is not endorsed or certified by TMDB.',
        )}
      </p>
      <h2>{tr('À quelle fréquence les notes changent-elles ?')}</h2>
      <p>
        {tr(
          'Quand la mention « Mise à jour quotidienne » apparaît, la date indique le jour des données IMDb. Les notes sont retirées 27 heures après la publication du fichier si aucune nouvelle version ne le remplace.',
        )}
      </p>
      <p>
        {tr(
          'Une fiche visible vérifie les notes externes chaque minute. L’heure de collecte ne donne pas la date du dernier vote. Les plateformes ont leurs propres délais. Les archives et les notes de relais sans date fiable sont exclues.',
        )}{' '}
        {tr('TVmaze peut conserver une réponse jusqu’à une heure.')}
      </p>
      <p>
        {tr(
          'L’âge du cache concerne la réponse de la plateforme. Pour les épisodes, on indique la plus ancienne réponse utilisée. Les réponses datées d’une heure ou plus sont exclues.',
        )}
      </p>
      <h2>{tr('Comment participe la communauté ?')}</h2>
      <p>
        {tr(
          'Chaque membre peut attribuer une note de 1 à 10 par titre et par épisode, puis la modifier ou la retirer. La moyenne des membres apparaît comme une source dès le premier vote. Les outils publics exposent les moyennes et les effectifs agrégés.',
        )}
      </p>
      <a className="exampleLink" href={local('/api')}>
        {tr('Consulter l’API et le serveur MCP')} <ArrowRight />
      </a>
    </main>
  )
}
export function Footer() {
  const { tr, local } = useLocale()

  return (
    <footer className="wrap foot">
      <div>
        <Brand />
        <p>{tr('Notes, épisodes et classements de séries, films, jeux vidéo et animés.')}</p>
        <LanguagePicker />
        <div className="gameCredit">
          {tr('Notes de jeux vidéo')}
          <a href="https://www.igdb.com/">
            <Source name="IGDB" />
          </a>
          <a href="https://rawg.io/">
            <Source name="RAWG" />
          </a>
        </div>
      </div>
      <div>
        <b>{tr('Explorer')}</b>
        {kinds.map((k) => (
          <a key={k} href={local(categoryPath(k))}>
            {tr(labels[k])}
          </a>
        ))}
      </div>
      <div>
        <b>{tr('Classements')}</b>
        {kinds.map((k) => (
          <a key={k} href={local(categoryPath(k, true))}>
            {tr(labels[k])}
          </a>
        ))}
      </div>
      <div>
        <b>Watch Peak</b>
        <a href={local('/espace')}>{tr('Mon espace')}</a>
        <a href={local('/comparer')}>{tr('Comparer')}</a>
        <a href={local('/offres')}>{tr('Offres et tarifs')}</a>
        <a href={local('/methode')}>{tr('Sources et méthode')}</a>
        <a href={local('/api')}>
          <CodeXml /> {tr('API et MCP')}
        </a>
        <a href={local('/liste')}>{tr('Ma liste')}</a>
        <RepositoryLink />
      </div>
    </footer>
  )
}

import { LanguagePicker } from './LanguagePicker.tsx'
import { InstallApp } from './InstallApp.tsx'
import { useLocale } from './Locale.tsx'
import { Source } from './ui/Source.tsx'
import { ArrowRight, ChevronRight, CodeXml, FolderDown } from 'lucide-react'
import { RatingTile } from './ui/RatingTile.tsx'
import { code } from '../shared/analytics.ts'
import { categoryPath, kinds, overview, episodeLeaders, titlePath } from '../shared/pages.ts'
import { type Title, labels } from '../shared/model.ts'
import { Brand, RepositoryLink } from './ui/components.tsx'
import { Legend } from './Charts.tsx'

export function TitleOverview({ title }: { title: Title }) {
  const { tr, local, locale } = useLocale()

  const best = episodeLeaders(title)
  return (
    <section className="recap">
      <h2>
        {title.name} {tr('en chiffres')}
      </h2>
      <p>{overview(title, locale)}</p>
      {best.length === 3 && (
        <>
          <h3>{tr('Épisodes les mieux notés')}</h3>
          <ol className="episodeLeaders">
            {best.map((e) => (
              <li key={code(e)}>
                <a href={local(titlePath(title) + '?season=' + e.s)}>
                  <RatingTile value={e.v} />
                  <span>
                    <small>{code(e)}</small>
                    <strong>{e.name || tr('Épisode') + ' ' + e.e}</strong>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="provenance">
        <a href={local('/methodology')}>{tr('Méthode de calcul')}</a> ·{' '}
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
          'Watch Peak regroupe les notes de séries, de films, de jeux vidéo et d’animés. Chaque fiche permet de retrouver les plateformes utilisées, leurs notes d’origine et le nombre de notes lorsqu’il est disponible.',
        )}
      </p>
      <h2>{tr('Comment est calculé le score global ?')}</h2>
      <p>
        {tr(
          'Chaque note est ramenée sur 10. Chaque plateforme compte une fois et a le même poids, quel que soit le nombre de notes.',
        )}
      </p>
      <p>
        {tr(
          'Une personne peut noter le même titre sur plusieurs plateformes. Chaque note compte dans le total.',
        )}
      </p>
      <p>
        <Source name="Watch Peak" /> ·{' '}
        {tr(
          'La répartition Watch Peak apparaît dès cinq notes publiques sur le titre. Les notes des épisodes sont comptées séparément.',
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
          'Les notes des joueurs sur IGDB sont divisées par dix. Les notes des spectateurs sur AlloCiné sont multipliées par deux.',
        )}
      </p>
      <p>
        {tr(
          'Pour Metacritic, seule la note des joueurs PC sur 10 entre dans la moyenne. Le Metascore de la presse est exclu.',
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
      <a className="exampleLink" href={local('/title/series-tt0903747?season=5')}>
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
      <h2>{tr('Tendances du moment')}</h2>
      <p>
        {tr('Watch Peak croise les tendances du jour de TMDB avec les audiences en direct de Trakt.')}{' '}
        {tr(
          'Les titres présents dans les deux classements passent en tête, puis la somme de leurs rangs les départage.',
        )}
      </p>
      <h2>{tr('D’où viennent les notes ?')}</h2>
      <p>
        {tr(
          'Watch Peak lit les notes directement auprès des plateformes et calcule la moyenne de sa communauté à partir des notes des membres. Un lien sans note ouvre la fiche ou la recherche sur la plateforme. Il ne change pas la moyenne.',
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
        ,{' '}
        <a href="https://www.metacritic.com/game/">
          <Source name="Metacritic" />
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
          'Une fiche ouverte vérifie les notes chaque minute. Si une plateforme ne répond pas, la dernière note vérifiée reste visible.',
        )}
      </p>
      <p>
        {tr(
          'Les notes IMDb proviennent du fichier quotidien. Les autres sources conservent leurs propres délais de mise à jour.',
        )}
      </p>
      <h2>{tr('Comment participe la communauté ?')}</h2>
      <p>
        {tr(
          'Chaque membre peut donner une note sur 10 au dixième près, la modifier ou la retirer. Les titres et leurs épisodes sont notés séparément. La moyenne Watch Peak apparaît dès la première note publique.',
        )}
      </p>
      <p>
        {tr(
          'Tu peux commenter sans noter et noter sans commenter. Les réponses et les réactions ne changent jamais la moyenne. Tu choisis sur ton profil les notes associées à ton pseudo.',
        )}{' '}
        <a href={local('/profile')}>{tr('Mon profil')}</a>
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
        <InstallApp />
        <a href={local('/offline')}>
          <FolderDown />
          {tr('Mes fiches hors ligne')}
        </a>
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
        <a href={local('/workspace')}>{tr('Mon espace')}</a>
        <a href={local('/studio')}>{tr('Studio de partage')}</a>
        <a href={local('/compare')}>{tr('Comparer')}</a>
        <a href={local('/pricing')}>{tr('Offres et tarifs')}</a>
        <a href={local('/methodology')}>{tr('Sources et méthode')}</a>
        <a href={local('/api')}>
          <CodeXml /> {tr('API et MCP')}
        </a>
        <a href={local('/community')}>{tr('Communauté')}</a>
        <a href={local('/watchlist')}>{tr('Ma liste')}</a>
        <a href="/privacy.html">{tr('Confidentialité')}</a>
        <a href="/data-deletion.html">{tr('Suppression des données')}</a>
        <RepositoryLink />
      </div>
    </footer>
  )
}

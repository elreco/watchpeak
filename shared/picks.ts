import type { Card, Kind } from './model.ts'
const list: Record<Kind, [string, string, string][]> = {
  series: [
    ['tt0903747', 'Breaking Bad', '2008'],
    ['tt0944947', 'Game of Thrones', '2011'],
    ['tt11280740', 'Severance', '2022'],
    ['tt3032476', 'Better Call Saul', '2015'],
    ['tt4574334', 'Stranger Things', '2016'],
    ['tt2085059', 'Black Mirror', '2011'],
    ['tt2356777', 'True Detective', '2014'],
    ['tt7366338', 'Chernobyl', '2019'],
    ['tt5753856', 'Dark', '2017'],
    ['tt5180504', 'The Witcher', '2019'],
    ['tt3581920', 'The Last of Us', '2023'],
    ['tt11126994', 'Arcane', '2021'],
  ],
  movie: [
    ['tt0816692', 'Interstellar', '2014'],
    ['tt15239678', 'Dune, deuxième partie', '2024'],
    ['tt1375666', 'Inception', '2010'],
    ['tt6751668', 'Parasite', '2019'],
    ['tt0468569', 'The Dark Knight', '2008'],
    ['tt15398776', 'Oppenheimer', '2023'],
    ['tt0137523', 'Fight Club', '1999'],
    ['tt0111161', 'Les Évadés', '1994'],
  ],
  game: [
    ['1245620', 'Elden Ring', '2022'],
    ['1086940', 'Baldur’s Gate 3', '2023'],
    ['1091500', 'Cyberpunk 2077', '2020'],
    ['292030', 'The Witcher 3', '2015'],
    ['1030300', 'Hollow Knight Silksong', '2025'],
    ['1145360', 'Hades', '2020'],
    ['1174180', 'Red Dead Redemption 2', '2019'],
    ['1903340', 'Clair Obscur · Expedition 33', '2025'],
  ],
  anime: [
    ['16498', 'L’Attaque des Titans', '2013'],
    ['52991', 'Frieren', '2023'],
    ['5114', 'Fullmetal Alchemist Brotherhood', '2009'],
    ['1535', 'Death Note', '2006'],
    ['38000', 'Demon Slayer', '2019'],
    ['40748', 'Jujutsu Kaisen', '2020'],
    ['9253', 'Steins;Gate', '2011'],
    ['1', 'Cowboy Bebop', '1998'],
  ],
}
export const picks: Card[] = (Object.keys(list) as Kind[]).flatMap((kind) =>
  list[kind].map(([key, name, year]) => ({
    kind,
    id: kind + '-' + key,
    name,
    year,
    poster:
      kind === 'game'
        ? 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' +
          key +
          '/library_600x900.jpg'
        : kind === 'anime'
          ? undefined
          : 'https://images.metahub.space/poster/small/' + key + '/img',
  })),
)

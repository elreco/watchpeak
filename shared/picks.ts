import type { Card, Kind } from './model.ts'
// Publisher-hosted thumbnails for the offline selection.
const posters: Record<string, string> = {
  tt0903747: 'https://static.tvmaze.com/uploads/images/medium_portrait/501/1253519.jpg',
  tt0944947: 'https://static.tvmaze.com/uploads/images/medium_portrait/498/1245274.jpg',
  tt11280740: 'https://static.tvmaze.com/uploads/images/medium_portrait/548/1371406.jpg',
  tt3032476: 'https://static.tvmaze.com/uploads/images/medium_portrait/501/1253515.jpg',
  tt4574334: 'https://static.tvmaze.com/uploads/images/medium_portrait/595/1489169.jpg',
  tt2085059: 'https://static.tvmaze.com/uploads/images/medium_portrait/564/1411764.jpg',
  tt2356777: 'https://static.tvmaze.com/uploads/images/medium_portrait/490/1226764.jpg',
  tt7366338: 'https://static.tvmaze.com/uploads/images/medium_portrait/193/482599.jpg',
  tt5753856: 'https://static.tvmaze.com/uploads/images/medium_portrait/504/1262352.jpg',
  tt5180504: 'https://static.tvmaze.com/uploads/images/medium_portrait/594/1486674.jpg',
  tt3581920: 'https://static.tvmaze.com/uploads/images/medium_portrait/563/1409008.jpg',
  tt11126994: 'https://static.tvmaze.com/uploads/images/medium_portrait/536/1340287.jpg',
  tt0816692: 'https://image.tmdb.org/t/p/w500/1pnigkWWy8W032o9TKDneBa3eVK.jpg',
  tt15239678: 'https://image.tmdb.org/t/p/w500/iRNbRAIGQQr5diGnjpwJFm0dgt4.jpg',
  tt1375666: 'https://image.tmdb.org/t/p/w500/aej3LRUga5rhgkmRP6XMFw3ejbl.jpg',
  tt6751668: 'https://image.tmdb.org/t/p/w500/7hLSzZX2jROmEXz2aEoh6JKUFy2.jpg',
  tt0468569: 'https://image.tmdb.org/t/p/w500/pyNXnq8QBWoK3b37RS6C3axwUOy.jpg',
  tt15398776: 'https://image.tmdb.org/t/p/w500/boAUuJBeID7VNp4L7LNMQs8mfQS.jpg',
  tt0137523: 'https://image.tmdb.org/t/p/w500/t1i10ptOivG4hV7erkX3tmKpiqm.jpg',
  tt0111161: 'https://image.tmdb.org/t/p/w500/t30GjttOdb5At1sYy8b3TOwFgWV.jpg',
}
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
        : posters[key],
  })),
)

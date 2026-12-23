import { syncDataset } from '../server/imdb/dataset.ts'

const info = await syncDataset()
console.log(
  'IMDb ·',
  info.runDate,
  '·',
  info.totalRatings,
  'notes ·',
  info.totalEpisodes,
  'épisodes · importé le',
  new Date(info.importedAt).toISOString(),
)

import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  define: {
    'import.meta.env.HAS_COVER': existsSync('public/breaking-bad.jpg'),
    'import.meta.env.HAS_TVMAZE_LOGO': existsSync('public/sources/tvmaze.png'),
    'import.meta.env.HAS_ALLOCINE_LOGO': existsSync('public/sources/allocine.png'),
    'import.meta.env.HAS_RAWG_LOGO': existsSync('public/sources/rawg.png'),
  },
  build: isSsrBuild
    ? { copyPublicDir: false }
    : {
        rolldownOptions: {
          input: ['index.html', 'offline.html'],
          output: {
            codeSplitting: { groups: [{ name: 'supabase', test: /node_modules\/@supabase\// }] },
          },
        },
      },
}))

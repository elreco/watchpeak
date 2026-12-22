import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  build: isSsrBuild
    ? { copyPublicDir: false }
    : {
        rolldownOptions: {
          output: {
            codeSplitting: { groups: [{ name: 'supabase', test: /node_modules\/@supabase\// }] },
          },
        },
      },
}))

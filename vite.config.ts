import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { devDebug } from './vite-plugin-dev-debug.ts'
import { excludePublicCourts, generateCourtPages } from './vite-plugin-generate-court-pages.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), generateCourtPages(), excludePublicCourts(), devDebug()],
  // The debug editor updates its own state; asset writes must not reload it mid-import.
  server: { watch: { ignored: ['**/public/paddle.json', '**/public/misspell.json', '**/public/paddles/**'] } },
})

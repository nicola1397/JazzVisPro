import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

// Writes the names of the built files into the service worker, so that every page is there offline
// after the first visit. They change with every version, and so does sw.js: the browser installs it again.
const offlineFiles = () => {
  let out = 'dist'
  return {
    name: 'offline-files',
    apply: 'build',
    configResolved(config) { out = resolve(config.root, config.build.outDir) },
    closeBundle() {
      const sw = join(out, 'sw.js'), code = readFileSync(sw, 'utf8')
      if (!code.includes('const BUILT = []')) this.error('sw.js: the list of the built files has no place to go')
      const files = readdirSync(join(out, 'assets')).sort().map(f => `./assets/${f}`)
      writeFileSync(sw, code.replace('const BUILT = []', () => `const BUILT = ${JSON.stringify(files)}`))
    },
  }
}

export default defineConfig({
  plugins: [vue(), offlineFiles()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  worker: { format: 'es' },
  // Unit tests (npm test); browser tests live in tests/e2e and run with Playwright
  test: {
    include: ['tests/unit/**/*.test.js'],
    environment: 'node',
    setupFiles: ['tests/unit/setup.js'],
  },
})

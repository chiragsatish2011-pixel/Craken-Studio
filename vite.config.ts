/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { build, defineConfig, type Plugin } from 'vite'

const require = createRequire(import.meta.url)
const VIRTUAL = 'virtual:craken-export-assets'
const RESOLVED = '\0' + VIRTUAL

/**
 * Compiles the site runtime (src/runtime/standalone.ts) and the 3D scene
 * module (src/runtime/scene-standalone.ts) into strings the exporter writes
 * into every published site. The editor imports the very same source files,
 * so editor preview and exported output can never drift apart.
 */
function crakenExportAssets(): Plugin {
  let cache: string | null = null
  const compile = async (entry: string, format: 'iife' | 'es', external: (id: string) => boolean) => {
    const out = await build({
      configFile: false,
      logLevel: 'silent',
      build: {
        write: false,
        minify: true,
        target: 'es2020',
        lib: { entry: resolve(import.meta.dirname, entry), formats: [format], name: 'CrakenRuntime', fileName: () => 'out.js' },
        rollupOptions: { external },
      },
    })
    const result = Array.isArray(out) ? out[0] : out
    if (!('output' in result)) throw new Error('unexpected build result')
    const chunk = result.output.find((o) => o.type === 'chunk')
    if (!chunk || chunk.type !== 'chunk') throw new Error('runtime build produced no chunk')
    return chunk.code
  }
  return {
    name: 'craken-export-assets',
    resolveId(id) {
      if (id === VIRTUAL) return RESOLVED
    },
    async load(id) {
      if (id !== RESOLVED) return
      if (!cache) {
        const runtime = await compile('src/runtime/standalone.ts', 'iife', () => false)
        const scene = await compile('src/runtime/scene-standalone.ts', 'es', (i) => i === 'three' || i.startsWith('three/'))
        // three's exports map hides package.json; its main entry lives in build/
        const threeDir = resolve(dirname(require.resolve('three')), '..')
        const files: Record<string, string> = {}
        const add = (rel: string, as: string) => (files[as] = readFileSync(resolve(threeDir, rel), 'utf8'))
        add('build/three.module.js', 'three.module.js')
        add('build/three.core.js', 'three.core.js')
        add('examples/jsm/loaders/GLTFLoader.js', 'addons/loaders/GLTFLoader.js')
        add('examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js')
        add('examples/jsm/controls/OrbitControls.js', 'addons/controls/OrbitControls.js')
        add('examples/jsm/environments/RoomEnvironment.js', 'addons/environments/RoomEnvironment.js')
        const threeLicense = readFileSync(resolve(threeDir, 'LICENSE'), 'utf8')
        cache =
          `export const runtimeJS = ${JSON.stringify(runtime)};\n` +
          `export const sceneJS = ${JSON.stringify(scene)};\n` +
          `export const threeFiles = ${JSON.stringify(files)};\n` +
          `export const threeLicense = ${JSON.stringify(threeLicense)};\n`
      }
      return cache
    },
  }
}

export default defineConfig({
  plugins: [react(), crakenExportAssets()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three'
          if (id.includes('node_modules/react')) return 'react'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
})

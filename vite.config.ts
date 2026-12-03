import { defineConfig, type Plugin } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import http from 'node:http'
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import util from 'node:util'
import { fileURLToPath } from 'node:url'

Object.defineProperty(util, '_extend', { value: Object.assign, writable: true, configurable: true })

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/**
 * Vite plugin that guarantees the SVMS Express backend server (port 5175)
 * is automatically running whenever the Vite app is opened.
 * This ensures all dashboard metrics, student records, and violations load immediately.
 */
function autoStartBackendServer(): Plugin {
  let serverProcess: ChildProcess | null = null

  function checkServerHealth(port = 5175): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume()
        if (res.statusCode && res.statusCode < 500) {
          resolve(true)
        } else {
          resolve(false)
        }
      })
      req.on('error', () => resolve(false))
      req.setTimeout(800, () => {
        req.destroy()
        resolve(false)
      })
    })
  }

  async function ensureServerRunning(watch = false) {
    const port = 5175
    if (await checkServerHealth(port)) {
      console.log(`\x1b[32m[SVMS]\x1b[0m Express backend is already running on http://127.0.0.1:${port}`)
      return
    }

    // Give a concurrently launched `npm run server` process a brief grace window
    // to finish SQLite initialization and bind 5175 before spawning a fallback child.
    for (let i = 0; i < 14; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (await checkServerHealth(port)) {
        console.log(`\x1b[32m[SVMS]\x1b[0m Express backend connected cleanly on http://127.0.0.1:${port}`)
        return
      }
    }

    console.log(`\x1b[33m[SVMS]\x1b[0m Express backend not detected on port ${port}. Starting fallback node ${watch ? '--watch ' : ''}server.js...`)
    const serverScript = path.resolve(__dirname, 'server.js')

    const serverArgs = watch
      ? ['--watch-path=server.js', '--watch-path=server', serverScript]
      : [serverScript]

    serverProcess = spawn(process.execPath, serverArgs, {
      stdio: 'inherit',
      shell: false,
    })

    serverProcess.on('error', (err) => {
      console.error('\x1b[31m[SVMS] Failed to start fallback backend server:\x1b[0m', err)
    })

    // Poll until backend finishes initialization before Vite begins serving requests
    for (let i = 0; i < 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (await checkServerHealth(port)) {
        console.log(`\x1b[32m[SVMS]\x1b[0m Express backend connected successfully! Records and dashboards ready.`)
        break
      }
    }
  }

  const cleanup = () => {
    if (serverProcess) {
      try {
        if (process.platform === 'win32' && serverProcess.pid) {
          spawn('taskkill', ['/pid', String(serverProcess.pid), '/f', '/t'])
        } else {
          serverProcess.kill()
        }
      } catch {
        // Ignore server shutdown errors during cleanup
      }
      serverProcess = null
    }
  }

  process.on('exit', cleanup)
  process.on('SIGINT', cleanup)
  process.on('SIGTERM', cleanup)

  return {
    name: 'auto-start-backend-server',
    async configureServer(server) {
      await ensureServerRunning(true)
      server.httpServer?.on('close', cleanup)
    },
    async configurePreviewServer(server) {
      await ensureServerRunning(false)
      server.httpServer?.on('close', cleanup)
    },
  }
}

/**
 * Strip redundant legacy .woff font URLs from @fontsource CSS imports.
 * Electron 45 (Chromium) and modern browsers load .woff2 natively, saving ~466 KB in dist/.
 */
function stripLegacyWoffFonts(): Plugin {
  return {
    name: 'strip-legacy-woff-fonts',
    enforce: 'pre',
    transform: {
      filter: { id: /@fontsource.*\.css$/ },
      handler(code) {
        const stripped = code.replace(/,\s*url\([^)]+\.woff\)\s*format\((['"])woff\1\)/gi, '')
        return stripped === code ? null : { code: stripped, map: null }
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    stripLegacyWoffFonts(),
    autoStartBackendServer(),
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  build: {
    chunkSizeWarningLimit: 900,
    modulePreload: {
      resolveDependencies(filename, deps, context) {
        if (context?.hostType === "html" || filename.includes("index-")) {
          return deps.filter((d) => !d.includes("vendor-pdf") && !d.includes("vendor-charts"));
        }
        return deps;
      },
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              priority: 30,
              test: /preload-helper|commonjsHelpers|node_modules[\\/](react|react-dom|react-router|react-is|scheduler)[\\/]/,
            },
            {
              name: "vendor-charts",
              priority: 20,
              test: /node_modules[\\/](recharts|d3-|victory-vendor)/,
            },
            {
              name: "vendor-pdf",
              priority: 20,
              test: /node_modules[\\/](jspdf|html2canvas|canvg|fflate|qrcode)[\\/]/,
            },
            {
              name: "vendor-xlsx",
              priority: 20,
              test: /node_modules[\\/]xlsx[\\/]/,
            },
            {
              name: "vendor-icons",
              priority: 20,
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5175",
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if (res && 'writeHead' in res && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Backend server is starting. Please refresh in a moment.' }))
            }
          })
        },
      },
      "/mobile-evidence": {
        target: "http://127.0.0.1:5175",
        changeOrigin: true,
        secure: false,
      },
      "/evidence-transfer": {
        target: "http://127.0.0.1:5175",
        changeOrigin: true,
        secure: false,
      },
    },
  },
})

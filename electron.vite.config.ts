import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const PROD_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"

const DEV_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws://localhost:* http://localhost:*; base-uri 'none'; form-action 'none'"

function cspPlugin(): Plugin {
  let isBuild = false
  return {
    name: 'actum-csp',
    configResolved(config) {
      isBuild = config.command === 'build'
    },
    transformIndexHtml(html) {
      const csp = isBuild ? PROD_CSP : DEV_CSP
      const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}" />`
      return html.replace('</head>', `    ${meta}\n  </head>`)
    }
  }
}

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), cspPlugin()]
  }
})

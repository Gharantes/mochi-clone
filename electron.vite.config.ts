import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Inline scripts are only needed by the dev server.
const strictCsp = {
  name: 'strict-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'").replace("connect-src 'self' ws:", "connect-src 'self'")
}

export default defineConfig({ main: {}, preload: {}, renderer: { plugins: [react(), strictCsp] } })

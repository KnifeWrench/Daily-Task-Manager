import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createGroupHandler } from './server/ad-groups.mjs'

// Serves the AD lookup API from the dev/preview server, so no separate helper process is needed.
const adGroups = () => {
  const handler = createGroupHandler()
  return {
    name: 'ad-groups',
    configureServer: (server: { middlewares: { use: (fn: typeof handler) => void } }) => { server.middlewares.use(handler) },
    configurePreviewServer: (server: { middlewares: { use: (fn: typeof handler) => void } }) => { server.middlewares.use(handler) },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), adGroups()],
})

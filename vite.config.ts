import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_LLM_API_URL || 'http://127.0.0.1:8080/v1/chat/completions'
  const proxyTarget = apiTarget.replace(/\/v1\/chat\/completions$/, '')

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '0.0.0.0',
      proxy: {
        '/api/llm': {
          target: proxyTarget,
          changeOrigin: true,
          rewrite: () => '/v1/chat/completions',
        },
      },
    },
  }
})

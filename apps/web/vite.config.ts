import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isStaticReplay = process.env.VITE_STATIC_REPLAY === 'true';

export default defineConfig({
  plugins: [react()],
  envDir: isStaticReplay ? './' : '../../',
  base: process.env.VITE_BASE_PATH || '/',
  server: {
    port: 5173,
    proxy: {
      '/api/control': {
        target: 'http://localhost:4041',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/control/, ''),
      },
    },
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    host: true,
    proxy: {
      '/auth/': { target: 'http://127.0.0.1:' + (process.env.CIVA_DEV_AUTH_PORT ?? '8081') },
      '/socket.io': { target: 'http://127.0.0.1:' + (process.env.CIVA_DEV_LOBBY_PORT ?? '8082'), ws: true },
    },
  },
  // Workspace packages export TypeScript source; Vite transpiles them directly.
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const buildVersion = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 12);

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __BUILD_VERSION__: JSON.stringify(`4.3.0-${buildVersion}`),
  },
  server: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  build: {
    assetsInlineLimit: 0,
    target: 'es2020',
    chunkSizeWarningLimit: 1900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) return 'phaser';
          if (id.includes('node_modules/react')) return 'react-vendor';
          if (id.includes('/src/game/') || id.includes('/src/engine/')) return 'game-runtime';
          return undefined;
        },
      },
    },
  },
});

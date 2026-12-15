import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: '.',
  publicDir: 'public',
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    /* librerías pesadas en paquetes aparte: se cachean y no se vuelven a bajar en cada versión nueva de la app */
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@supabase')) return 'supabase';
          if (id.includes('@dnd-kit')) return 'dndkit';
          if (id.includes('react-zoom-pan-pinch')) return 'zoompan';
        },
      },
    },
  },
});

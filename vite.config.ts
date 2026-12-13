import { defineConfig } from 'vite';

export default defineConfig({
  // Path relatif agar build statis mudah di-host (termasuk CrazyGames nanti).
  base: './',
  build: {
    target: 'es2020',
  },
});

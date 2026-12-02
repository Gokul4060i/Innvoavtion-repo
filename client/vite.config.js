import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), 'VITE_').VITE_DEV_API_TARGET || 'http://localhost:4000';
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // Code shared with the mobile app. Dependency-free plain JS, compiled as part of this app.
        '@brightnest/shared': fileURLToPath(new URL('../packages/shared/src/index.js', import.meta.url)),
      },
    },
    // In development the API is proxied so the session cookie is same-origin (no CORS needed).
    server: {
      port: 5173,
      fs: { allow: ['.', '../packages/shared'] },
      proxy: {
        '/api': { target, changeOrigin: false },
        '/uploads': { target, changeOrigin: false },
        '/sitemap.xml': { target },
        '/robots.txt': { target },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        '/api': { target },
        '/uploads': { target },
        '/sitemap.xml': { target },
        '/robots.txt': { target },
      },
    },
    build: {
      // Let the bundler split by route: the admin dashboard (charts) and staff workspace are lazy-loaded,
      // so storefront visitors never download them.
      chunkSizeWarningLimit: 600,
    },
  };
});

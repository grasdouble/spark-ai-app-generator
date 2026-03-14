import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, PluginOption } from "vite";

import sparkPlugin from "@github/spark/spark-vite-plugin";
import createIconImportProxy from "@github/spark/vitePhosphorIconProxyPlugin";
import { resolve } from 'path'

const projectRoot = process.env.PROJECT_ROOT || import.meta.dirname

// https://vite.dev/config/
export default defineConfig({
  base: process.env.NODE_ENV === 'production' ? '/github-spark-clone/' : '/',
  plugins: [
    react(),
    tailwindcss(),
    // DO NOT REMOVE
    createIconImportProxy() as PluginOption,
    sparkPlugin() as PluginOption,
  ],
  resolve: {
    alias: {
      '@': resolve(projectRoot, 'src')
    }
  },
  server: {
    allowedHosts: true,
    proxy: {
      '/github-models-proxy': {
        target: 'https://models.github.ai',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/github-models-proxy/, ''),
      },
      '/1minai-proxy': {
        target: 'https://api.1min.ai',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/1minai-proxy/, ''),
      },
    },
  },
  optimizeDeps: {
    exclude: ['esbuild-wasm', 'esbuild-wasm/esm/browser.min.js'],
  },
});

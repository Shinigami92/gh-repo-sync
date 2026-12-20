import vue from '@vitejs/plugin-vue';
import UnoCSS from 'unocss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://avatars.githubusercontent.com",
  "connect-src 'self' https://api.github.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/**
 * Inject a strict Content-Security-Policy into the production build only.
 * The decrypted tokens live in memory, so the less third-party code can run
 * or exfiltrate data, the better. Dev mode is skipped because Vite injects
 * inline scripts and websocket connections for HMR.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ],
    },
  };
}

export default defineConfig({
  // Relative base so the build works on any GitHub Pages path (including forks).
  base: './',
  plugins: [vue(), UnoCSS(), contentSecurityPolicy()],
  build: {
    target: 'esnext',
  },
});

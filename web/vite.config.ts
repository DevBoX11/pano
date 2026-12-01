/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Ayrı yüklenen kütüphaneler: build.py bunları assets/vendor/ altına kopyalar, burada SRI özetleri hesaplanır. */
const VENDOR = {
  exceljs: 'node_modules/exceljs/dist/exceljs.min.js',
  mermaid: 'node_modules/mermaid/dist/mermaid.min.js',
} as const;
const vendorInfo = Object.fromEntries(
  Object.entries(VENDOR).map(([name, path]) => {
    const body = readFileSync(new URL(path, import.meta.url));
    const version = JSON.parse(readFileSync(new URL(`node_modules/${name}/package.json`, import.meta.url), 'utf8')).version;
    return [name, { file: `${name}-${version}.min.js`, sri: 'sha384-' + createHash('sha384').update(body).digest('base64') }];
  }),
);

// Panel sunucusu (index.php) bu çıktıyı kendi güvenli yoluyla (imzalı adres + SRI + nonce) sunar.
// Bu yüzden tek bir JS ve tek bir CSS dosyası üretilir, adları sabittir.
export default defineConfig({
  plugins: [
    react(),
    {
      // Kod dosyası sunucuda .php içinde saklanır; "<?" PHP etiketi sanılmasın.
      // marked kütüphanesindeki tek düzenli ifade aynı anlamla yeniden yazılır: <? → (?:<)?
      name: 'php-safe',
      renderChunk: code => (code.includes('<?') ? code.split('<?(').join('(?:<)?(') : null),
    },
  ],
  define: { __VENDOR__: JSON.stringify(vendorInfo) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Birim testleri src içinde; e2e klasörü Playwright'ın
  test: { include: ['src/**/*.test.{ts,tsx}'] },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    modulePreload: false,
    sourcemap: false,
    rollupOptions: {
      input: 'src/main.tsx',
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'ui.js',
        assetFileNames: 'ui.[ext]',
      },
    },
  },
});

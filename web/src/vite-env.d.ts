/// <reference types="vite/client" />

/** vite.config.ts: ayrı yüklenen kütüphanelerin dosya adı ve SRI özeti */
declare const __VENDOR__: Record<'exceljs' | 'mermaid', { file: string; sri: string }>;

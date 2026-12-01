/**
 * Büyük kütüphaneler (Excel, diyagram) ana dosyaya gömülmez; yalnızca gerektiğinde ayrı dosyadan yüklenir.
 * Güvenlik: panelin içerik güvenlik politikası yalnızca panelin kendi "nonce" değerini taşıyan betiklere izin verir.
 * Yeni betik bu nonce ile ve derleme sırasında hesaplanan SRI özetiyle eklenir: dosya değiştirilmişse tarayıcı çalıştırmaz.
 */
type Vendor = 'exceljs' | 'mermaid';

const FILES: Record<Vendor, { file: string; sri: string; global: string }> = {
  exceljs: { file: __VENDOR__.exceljs.file, sri: __VENDOR__.exceljs.sri, global: 'ExcelJS' },
  mermaid: { file: __VENDOR__.mermaid.file, sri: __VENDOR__.mermaid.sri, global: 'mermaid' },
};

const cache = new Map<Vendor, Promise<any>>();

export function loadVendor<T = any>(name: Vendor): Promise<T> {
  const hit = cache.get(name);
  if (hit) return hit;
  const v = FILES[name];
  const p = new Promise<T>((resolve, reject) => {
    const g = (window as any)[v.global];
    if (g) return resolve(g);
    const s = document.createElement('script');
    s.src = new URL('assets/vendor/' + v.file, location.href).href;
    s.integrity = v.sri;
    s.crossOrigin = 'anonymous';
    s.async = true;
    const nonce = (document.querySelector('script[nonce]') as HTMLScriptElement | null)?.nonce;
    if (nonce) s.nonce = nonce;
    s.onload = () => {
      const lib = (window as any)[v.global];
      lib ? resolve(lib) : reject(new Error('Kütüphane yüklendi ama başlatılamadı.'));
    };
    s.onerror = () => {
      cache.delete(name);
      reject(new Error('Gerekli dosya indirilemedi. İnternet bağlantını kontrol edip tekrar dene.'));
    };
    document.head.append(s);
  });
  cache.set(name, p);
  return p;
}

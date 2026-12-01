import { api } from '@/lib/api';
import { loadImg, uid, type Card } from './model';

const toBlob = (cv: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>(r => cv.toBlob(r, type, q));

/**
 * Görseli hazırlar ve sunucuya yükler: 1800 pikselden büyükse küçültülür, WEBP'ye çevrilir (GIF olduğu gibi kalır).
 * Panoya eklenecek görsel kartını döner (konumu çağıran verir).
 */
export async function uploadImage(file: File): Promise<Card | null> {
  if (!file.type.startsWith('image/')) return null;
  let blob: Blob = file,
    w = 400,
    h = 300;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (bmp) {
    w = bmp.width;
    h = bmp.height;
    const s = Math.min(1, 1800 / Math.max(w, h));
    if (file.type !== 'image/gif' && (s < 1 || file.size > 900000)) {
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * s);
      cv.height = Math.round(h * s);
      cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
      let b = await toBlob(cv, 'image/webp', 0.85);
      if (!b || b.type !== 'image/webp') b = await toBlob(cv, 'image/jpeg', 0.85);
      if (b) {
        blob = b;
        w = cv.width;
        h = cv.height;
      }
    }
    bmp.close?.();
  }
  const fd = new FormData();
  fd.append('file', blob, 'gorsel');
  const { url } = await api<{ url: string }>('upload', { body: fd });
  let cw = 260,
    ch = Math.round((cw * h) / w);
  if (ch > 360) {
    ch = 360;
    cw = Math.round((ch * w) / h);
  }
  return { id: uid(), type: 'image', x: 0, y: 0, w: Math.max(cw, 80), h: Math.max(ch, 60), src: url };
}

/** Yapay zekâya gönderilecek küçük JPEG (en fazla 768 piksel). */
export async function imageAsDataUrl(src: string) {
  let blobUrl: string | null = null,
    url = src;
  if (!/^data:/.test(src)) {
    const r = await fetch(src, { credentials: 'same-origin' });
    blobUrl = URL.createObjectURL(await r.blob());
    url = blobUrl;
  }
  try {
    const img = await loadImg(url);
    const sc = Math.min(1, 768 / Math.max(img.naturalWidth || 768, img.naturalHeight || 768));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round((img.naturalWidth || 768) * sc));
    cv.height = Math.max(1, Math.round((img.naturalHeight || 768) * sc));
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
}

/** Paylaşım bağlantısıyla açılan panoda görseller bağlantının anahtarıyla istenir. */
export function imageSrc(src: string | undefined, shareToken: string) {
  if (!src) return '';
  return shareToken && /^api\.php\?action=image&/.test(src) ? `${src}&s=${shareToken}` : src;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export type SaveState = 'saved' | 'pending' | 'saving' | 'error';

type Options<T> = {
  docId: number;
  clean: (raw: unknown) => T | null;
  template: (title?: string) => T;
  /** Çakışmada sunucudaki kopya + benim dokunduğum öğeler. '*' dokunulduysa yerel kopya kazanır. */
  merge: (server: T, local: T, touched: Set<string>) => T;
  readOnly: boolean;
  onConflict?: () => void;
  onError?: (msg: string) => void;
};

/**
 * Sunucuda saklanan bir belgeyi (1: oyun tasarım belgesi, 2: görev tahtası) yönetir:
 * yükler, değişiklikleri 0,8 sn sonra kaydeder, çakışmayı birleştirir, 5 sn'de bir başka cihazdaki değişikliği çeker.
 */
export function useSyncedDoc<T>(o: Options<T>) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const ref = useRef({ data: null as T | null, rev: 0, dirty: false, saving: false, timer: 0 as any, touched: new Set<string>() });
  const opts = useRef(o);
  opts.current = o;

  const adopt = useCallback((d: T, rev: number) => {
    ref.current.data = d;
    ref.current.rev = rev;
    setData(d);
  }, []);

  const fetchDoc = useCallback(async () => {
    const r = await api<{ rev: number; title: string; data: unknown }>('doc_load', { query: { doc: opts.current.docId } });
    return { rev: r.rev || 0, data: opts.current.clean(r.data) || opts.current.template(r.title) };
  }, []);

  const load = useCallback(() => {
    let alive = true;
    setError(null);
    // 15 saniyede cevap gelmezse sonsuza kadar "Yükleniyor" göstermek yerine hata ver
    const slow = setTimeout(() => {
      if (alive && !ref.current.data)
        setError('Sunucu 15 saniyedir cevap vermiyor. Barındırma sunucusu şu an yoğun olabilir; birkaç dakika sonra tekrar dene.');
    }, 15000);
    fetchDoc()
      .then(f => {
        if (alive) {
          adopt(f.data, f.rev);
          setError(null);
        }
      })
      .catch(e => {
        if (alive && e.message !== 'auth') setError(e.message || String(e));
      })
      .finally(() => clearTimeout(slow));
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, [fetchDoc, adopt]);
  useEffect(() => load(), [load]);

  const save = useCallback(async (): Promise<void> => {
    const s = ref.current;
    clearTimeout(s.timer);
    if (!s.dirty || opts.current.readOnly || !s.data) return;
    if (s.saving) {
      s.timer = setTimeout(save, 500);
      return;
    }
    s.saving = true;
    setState('saving');
    const sent = new Set(s.touched);
    s.touched.clear();
    s.dirty = false;
    let again = false;
    try {
      const r = await api<{ rev: number; data: unknown }>('doc_save', { json: { doc: opts.current.docId, rev: s.rev, data: s.data } });
      if (r.status === 409) {
        const srv = opts.current.clean(r.data);
        const merged = srv && !sent.has('*') ? opts.current.merge(srv, s.data, sent) : s.data;
        sent.forEach(id => s.touched.add(id));
        s.dirty = true;
        again = true;
        adopt(merged, r.rev || 0);
        opts.current.onConflict?.();
      } else {
        s.rev = r.rev;
        again = s.dirty;
        setState(s.dirty ? 'pending' : 'saved');
      }
    } catch (e: any) {
      // Yetki yok (ör. silme yetkisi olmadan öğe silindi): tekrar denenmez, belgenin sunucudaki hali yüklenir
      if (e?.status === 403) {
        s.dirty = false;
        s.touched.clear();
        setState('saved');
        opts.current.onError?.(e.message);
        load();
        return;
      }
      sent.forEach(id => s.touched.add(id));
      s.dirty = true;
      setState('error');
      if (e.message !== 'auth') opts.current.onError?.(e.message);
    } finally {
      s.saving = false;
    }
    if (again) s.timer = setTimeout(save, 300);
  }, [adopt, load]);

  /** Belgeyi değiştir. fn kopya üzerinde çalışır; touched: değişen öğenin kimliği ('*' = yapı değişti). */
  const update = useCallback(
    (fn: (draft: T) => void, touched: string = '*') => {
      const s = ref.current;
      if (!s.data || opts.current.readOnly) return;
      const next: T = typeof structuredClone === 'function' ? structuredClone(s.data) : JSON.parse(JSON.stringify(s.data));
      fn(next);
      s.data = next;
      setData(next);
      s.touched.add(touched);
      s.dirty = true;
      setState('pending');
      clearTimeout(s.timer);
      s.timer = setTimeout(save, 800);
    },
    [save],
  );

  // Canlı senkron: değişiklik yokken 15 sn'de bir sürümü sor (paylaşımlı sunucuyu yormamak için)
  useEffect(() => {
    const t = setInterval(async () => {
      const s = ref.current;
      if (document.hidden || s.dirty || s.saving || !s.data) return;
      try {
        const r = await api<{ rev: number }>('doc_rev', { query: { doc: opts.current.docId } });
        if (r.rev === s.rev || s.dirty || s.saving) return;
        const f = await fetchDoc();
        if (!s.dirty && !s.saving) adopt(f.data, f.rev);
      } catch {
        /* sessiz */
      }
    }, 15000);
    const flush = () => {
      if (ref.current.dirty) save();
    };
    const vis = () => {
      if (document.hidden) flush();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (ref.current.dirty || ref.current.saving) {
        save();
        e.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('beforeunload', unload);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('beforeunload', unload);
      flush();
    };
  }, [fetchDoc, save, adopt]);

  return {
    data,
    state,
    error,
    retry: () => {
      load();
    },
    update,
    save,
    reload: async () => {
      const f = await fetchDoc();
      adopt(f.data, f.rev);
    },
  };
}

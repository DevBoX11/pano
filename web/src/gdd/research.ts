/* Araştırma ajanı: adımları sırayla sunucuya yaptırır, her adımın sonucunu hemen belgeye yazar (yarıda kalırsa devam edilir). */
import { api } from '@/lib/api';
import { cleanJson, DOSSIER_STEPS, type Dossier, type DossierStep, type Gdd } from '@/lib/gdd';

type StepResult = { data: unknown; sources: { title: string; uri: string }[]; queries: string[]; entry: string; grounded?: boolean };
export type Progress = { step: DossierStep; queries: string[] };

/** Oyunun özeti: dersler adımı projeyi tanısın diye. */
function studioBrief(g: Gdd) {
  const plain = (t: string) =>
    t
      .replace(/[#*_>`[\]]/g, '')
      .replace(/\n{2,}/g, '\n')
      .trim()
      .slice(0, 900);
  return {
    oyun: plain(g.sections.find(x => x.id === 'ozet')?.body || ''),
    sutunlar: (g.pillars || []).map(p => `${p.name}: ${p.desc}`),
    ozellikler: g.sections
      .filter(x => x.kind === 'feature' && x.feature?.scope !== 'cut')
      .map(x => x.title)
      .slice(0, 15),
    tanitim: g.tagline || '',
  };
}

/**
 * Eksik adımları çalıştırır. save: her adımdan sonra dosyayı belgeye yazar.
 * signal: kullanıcı durdurursa sonraki adıma geçmez (o anki istek sunucuda tamamlanır).
 */
export async function research(
  name: string,
  g: Gdd,
  start: Dossier | undefined,
  save: (d: Dossier) => void,
  onStep: (p: Progress | null) => void,
  signal: { stop: boolean },
  redo = false,
) {
  let d: Dossier = redo || !start ? { at: new Date().toISOString(), steps: {}, sources: [], queries: [], entry: '' } : structuredClone(start);
  for (const [step] of DOSSIER_STEPS) {
    if (signal.stop) break;
    if (d.steps[step]) continue;
    onStep({ step, queries: [] });
    const known = Object.fromEntries(Object.entries(d.steps).map(([k, v]) => [k, v]));
    const r = await api<StepResult>('ai_research_step', { json: { step, game: name, known, studio: step === 'lessons' ? studioBrief(g) : {} } });
    onStep({ step, queries: r.queries || [] });
    const seen = new Set(d.sources.map(x => x.uri));
    d = {
      ...d,
      at: new Date().toISOString(),
      steps: { ...d.steps, [step]: cleanJson(r.data) },
      sources: [...d.sources, ...(r.sources || []).filter(x => !seen.has(x.uri))].slice(0, 60),
      queries: [...d.queries, ...(r.queries || [])].slice(0, 40),
      entry: r.entry || d.entry,
      offline: r.grounded === false ? [...(d.offline || []).filter(x => x !== step), step] : (d.offline || []).filter(x => x !== step),
    };
    save(d);
  }
  onStep(null);
  return d;
}

/* ---- dosyadan okuma yardımcıları (model bazen alan adlarını değiştirebilir; eksikler boş döner) ---- */
export const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
export const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
export const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});

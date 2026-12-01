/* Görev tahtasını (belge 2) sayfa açık olmadan değiştirmek: odak zamanlayıcısı, Unity sayfası, pano. */
import { api } from '@/lib/api';
import { tasksClean, tasksTemplate, type Board } from '@/lib/tasks';

/** Belgeyi okur, değiştirir, kaydeder; o sırada başka yerde değiştiyse yeniden dener. */
export async function mutateTasks<R>(fn: (b: Board) => R): Promise<R> {
  for (let i = 0; i < 4; i++) {
    const r = await api<{ rev: number; data: unknown }>('doc_load', { query: { doc: 2 } });
    const b = tasksClean(r.data) || tasksTemplate();
    const out = fn(b);
    const w = await api('doc_save', { json: { doc: 2, rev: r.rev || 0, data: b } });
    if (w.status !== 409) {
      window.dispatchEvent(new Event('moganbox-tasks-changed'));
      return out;
    }
  }
  throw new Error('Görevler o sırada değişiyordu. Birazdan tekrar dene.');
}

export async function loadTasks(): Promise<Board> {
  const r = await api<{ data: unknown }>('doc_load', { query: { doc: 2 } });
  return tasksClean(r.data) || tasksTemplate();
}

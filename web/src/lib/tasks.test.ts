import { describe, expect, it } from 'vitest';
import {
  defaultGates,
  discSplit,
  forecast,
  gateDone,
  isBlocked,
  lastWeek,
  msProgress,
  newTask,
  suggestions,
  tasksClean,
  tasksMerge,
  tasksTemplate,
  unblockAfter,
  velocity,
  type Board,
  type Task,
} from './tasks';

const NOW = new Date('2026-11-18T10:00:00'); // Çarşamba
const board = (tasks: Partial<Task>[], extra: Partial<Board> = {}): Board =>
  tasksClean({
    v: 1,
    title: 'T',
    milestones: [
      { id: 'm-proto', title: 'Prototip', due: '' },
      { id: 'm-beta', title: 'Beta', due: '2026-12-16' },
    ],
    tasks: tasks.map((t, i) => ({ ...newTask(t.title || `g${i}`), id: `t${i}`, ...t })),
    ...extra,
  })!;
const doneOn = (iso: string, size: Task['size'] = 'M', ms = 'm-proto'): Partial<Task> => ({ col: 'done', doneAt: iso + 'T12:00:00', size, ms });

describe('görev verisi', () => {
  it('eski veri bozulmaz, yeni alanlar temizlenir', () => {
    const b = tasksClean({
      tasks: [
        { id: 'a', title: 'Eski görev', col: 'todo' },
        {
          id: 'b',
          title: 'Yeni',
          disc: 'art',
          size: 'XL',
          scope: 'cut',
          scopeNote: 'zaman yok',
          subs: [
            { id: 's1', text: 'x', done: true },
            { id: '!!', text: 'bozuk' },
          ],
          blocked: { note: '', by: 'yok' },
          kind: 'bug',
          bug: { sev: 9, steps: '1. Göle git' },
          card: { board: 1, id: 'c1' },
          spent: 25.4,
          today: '2026-11-18',
          hack: 1,
        },
      ],
      milestones: [
        { id: 'm-beta', title: 'Beta' },
        { id: 'ozel', title: 'Özel', gates: [] },
      ],
    })!;
    const [a, x] = b.tasks;
    expect(a).toMatchObject({ title: 'Eski görev', col: 'todo' });
    expect(a.disc).toBeUndefined();
    expect(x).toMatchObject({
      disc: 'art',
      size: 'XL',
      scope: 'cut',
      scopeNote: 'zaman yok',
      kind: 'bug',
      card: { board: 1, id: 'c1' },
      spent: 25,
      today: '2026-11-18',
    });
    expect(x.subs).toEqual([{ id: 's1', text: 'x', done: true }]);
    expect(x.blocked).toBeUndefined(); // olmayan göreve bağlı engel düşer
    expect(x.bug!.sev).toBe(3);
    expect((x as any).hack).toBeUndefined();
    // Kriteri olmayan hazır taşa hazır kriterler gelir; boş listesi olan özel taşınki boş kalır
    expect(b.milestones[0].gates!.length).toBe(5);
    expect(b.milestones[0].gates!.some(g => g.auto === 'nocrit')).toBe(true);
    expect(b.milestones[1].gates).toEqual([]);
    expect(b.tests).toEqual([]);
  });

  it('şablonda kriterler ve boyutlar var', () => {
    const t = tasksTemplate();
    expect(t.milestones.every(m => m.gates!.length > 0)).toBe(true);
    expect(t.tasks.every(x => x.size && x.disc)).toBe(true);
    expect(tasksClean(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });

  it('ilerleme puanla ölçülür, kesilenler sayılmaz, kriterler bitişi belirler', () => {
    const b = board([
      { ms: 'm-proto', size: 'L', col: 'done' },
      { ms: 'm-proto', size: 'S' },
      { ms: 'm-proto', size: 'XL', scope: 'cut' },
    ]);
    const p = msProgress(b, 'm-proto');
    expect([p.n, p.d, p.pts, p.dpts, p.ppct]).toEqual([2, 1, 5, 4, 80]);
    expect(p.complete).toBe(false);
    b.tasks[1].col = 'done';
    expect(msProgress(b, 'm-proto').complete).toBe(false); // kriterler işaretlenmedi
    b.milestones[0].gates!.forEach(g => {
      g.done = true;
    });
    expect(msProgress(b, 'm-proto').complete).toBe(true);
  });

  it('otomatik kriter açık hatalara bakar', () => {
    const b = board([{ kind: 'bug', bug: { sev: 2 } as any }]);
    const nocrit = defaultGates('m-beta').find(g => g.auto === 'nocrit')!,
      nobig = defaultGates('m-cikis').find(g => g.auto === 'nobig')!;
    expect(gateDone(b, nocrit)).toBe(true);
    expect(gateDone(b, nobig)).toBe(false);
    b.tasks[0].col = 'done';
    expect(gateDone(b, nobig)).toBe(true);
  });

  it('haftalık hız ve "ne zaman biter" tahmini', () => {
    // Son 4 tam hafta: 4, 2, 6, 4 puan (ortalama 4)
    const b = board([
      doneOn('2026-10-20', 'L'),
      doneOn('2026-10-28', 'M'),
      doneOn('2026-11-03', 'L'),
      doneOn('2026-11-04', 'M'),
      doneOn('2026-11-10', 'L'),
      doneOn('2026-11-17', 'S'), // bu hafta: tahmine girmez
      ...Array.from({ length: 4 }, () => ({ ms: 'm-proto', size: 'M' as const })), // 8 puan
      ...Array.from({ length: 4 }, () => ({ ms: 'm-beta', size: 'L' as const })), // 16 puan
      { ms: 'm-beta' }, // boyutsuz → M
    ]);
    const v = velocity(b, 5, NOW);
    expect(v.map(w => w.pts)).toEqual([4, 2, 6, 4, 1]);
    const f = forecast(b, 'm-beta', NOW);
    expect(f.remaining).toBe(26); // önceki taş dahil
    expect(f.unsized).toBe(1);
    expect(f.avg).toBe(4);
    expect(f.early).toBe('2026-12-19'); // 26/6 hafta = 31 gün
    expect(f.late).toBe('2027-02-17'); // 26/2 hafta = 91 gün
    expect(f.verdict).toBe('late');
    expect(f.cut).toBe(26 - Math.floor(4 * 4)); // hedefe 4 hafta var
    expect(forecast(board([]), 'm-beta', NOW).verdict).toBe('done');
    expect(forecast(board([{ ms: 'm-beta' }]), 'm-beta', NOW).verdict).toBe('nodata');
  });

  it('engel, öneriler, disiplin dağılımı, geçen hafta', () => {
    const b = board(
      [
        { title: 'ses', disc: 'audio', size: 'L' },
        { title: 'bekleyen', blocked: { note: '', by: 't0' }, prio: 2 },
        { title: 'yarım', col: 'doing' },
        { title: 'bugün', today: '2026-11-18' },
        { title: 'kesik', scope: 'later' },
        { ...doneOn('2026-11-11', 'L'), disc: 'art' },
      ],
      {
        focus: [
          { d: '2026-11-12', task: 't0', min: 50 },
          { d: '2026-11-18', task: 't0', min: 25 },
        ],
      },
    );
    expect(isBlocked(b, b.tasks[1])).toBe(true);
    expect(suggestions(b, '2026-11-18').map(t => t.title)).toEqual(['yarım', 'ses']);
    b.tasks[0].col = 'done';
    expect(unblockAfter(b, 't0').map(t => t.title)).toEqual(['bekleyen']);
    expect(b.tasks[1].blocked).toBeUndefined();
    expect(discSplit(b)[0]).toEqual(['', 6]);
    expect(lastWeek(b, NOW)).toEqual({ start: '2026-11-09', count: 1, pts: 4, min: 50, top: 'Sanat' });
  });

  it('oyun testleri kimlikle birleşir', () => {
    const srv = board([], { tests: [{ id: 'p1', name: 'Ayşe', notes: [] } as any] });
    const local = board([], {
      tests: [{ id: 'p1', name: 'Ayşe', notes: [{ id: 'n1', at: '', tag: 'bug', text: 'çöktü' }] } as any, { id: 'p2', name: 'Can', notes: [] } as any],
    });
    const m = tasksMerge(srv, local, new Set(['p1', 'p2']));
    expect(m.tests!.map(t => [t.id, t.notes.length])).toEqual([
      ['p1', 1],
      ['p2', 0],
    ]);
  });
});

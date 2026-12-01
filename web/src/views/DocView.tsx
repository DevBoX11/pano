import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { Mermaid } from '@/components/Mermaid';
import { EVO_CODE, MERMAID_SAMPLE, RichEditor, type RichHandle } from '@/gdd/RichEditor';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronDown,
  Columns2,
  Eye,
  FileDown,
  Heading2,
  Import,
  Italic,
  Link2,
  List,
  ListChecks,
  ListTree,
  MoreHorizontal,
  PenLine,
  Plus,
  Quote,
  Table2,
  Workflow,
  Trash2,
} from 'lucide-react';
import { FilePdf } from '@phosphor-icons/react';
import { useApp } from '@/lib/app';
import { pdfToast } from '@/lib/pdf';
import { gddPdf } from '@/lib/exports';
import { api } from '@/lib/api';
import {
  emptyFeature,
  gddClean,
  gddMarkdown,
  gddMerge,
  gddTemplate,
  health,
  REVIEW_CHECKS,
  STATUS,
  STATUS_SCORE,
  statusLabel,
  type Gdd,
  type SecStatus,
  type Section,
} from '@/lib/gdd';
import type { Board as TaskBoard } from '@/lib/tasks';
import { loadTasks } from '@/tasks/ops';
import { uploadImage } from '@/board/images';
import { FeatureCard } from '@/gdd/FeatureCard';
import { BasicsTab, ContentTab, ExperienceTab, FeaturesTab } from '@/gdd/Tabs';
import { EconomyTab } from '@/gdd/Economy';
import {
  FileText as PhDoc,
  Sparkle as PhFeat,
  Smiley as PhExp,
  Coins as PhEco,
  Package as PhContent,
  Compass as PhBasics,
  Heartbeat as PhHealth,
  Image as PhImage,
  MagnifyingGlass as PhSearch,
} from '@phosphor-icons/react';
import { onCmd } from '@/lib/ui';
import { useSyncedDoc } from '@/lib/useSyncedDoc';
import { cn, download, uid, wordsOf } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Tip } from '@/components/ui/menu';
import { Badge, Progress, Segmented } from '@/components/ui/misc';
import { SaveDot } from '@/components/SaveDot';
import { PageHeader } from '@/components/layout';
import { useMedia } from '@/components/shell';
import { ViewTabs } from '@/components/workspace';
import { selected as evoSelected } from '@/components/ui/filter';
import { useMotionPrefs } from '@/lib/motion';
import { ErrorState } from '@/components/ErrorState';

const DOT: Record<SecStatus, string> = { empty: 'ring-1 ring-inset ring-muted-foreground/60', draft: 'bg-warning', review: 'bg-primary', done: 'bg-success' };
/**
 * Önizlemede kod bloğu; dili "mermaid" ise diyagram. Bileşen dışında tanımlı: satır içi tanım her çizimde yeni bir
 * bileşen türü sayılır, React diyagramı her tuş vuruşunda baştan kurar ve çizim hiç bitmezdi.
 */
const MdPre: NonNullable<Components['pre']> = ({ node, children, ...p }) => {
  const code = node?.children?.[0] as any;
  const cls = code?.properties?.className;
  if (Array.isArray(cls) && cls.includes('language-mermaid')) return <Mermaid code={(code.children || []).map((x: any) => x.value || '').join('')} />;
  return <pre {...p}>{children}</pre>;
};

type Pane = 'rich' | 'write' | 'split' | 'preview';
const LS_PANE = 'moganbox-pano-docpane';

const ROUTINE: [string, string][] = [
  ['sabah', 'Sabah'],
  ['ogle', 'Öğle'],
  ['aksam', 'Akşam'],
  ['gece', 'Gece'],
];
const cell = (v: unknown) =>
  String(v || '')
    .replace(/\|/g, '/')
    .replace(/\n+/g, ' ');
const SOURCES: Record<string, [string, string, (l: any[]) => string]> = {
  creature: [
    'Yaratıklar',
    'Panolarda hiç yaratık kartı yok.',
    l =>
      l
        .map(c => {
          const r = ROUTINE.filter(([k]) => c.routine && c.routine[k])
            .map(([k, n]) => `${n}: ${c.routine[k]}`)
            .join(' · ');
          return [
            `### ${c.name || 'Adsız yaratık'}`,
            c.habitat && `- **Yaşam alanı:** ${c.habitat}`,
            c.trait && `- **Huyu:** ${c.trait}`,
            r && `- **Günlük rutin:** ${r}`,
            Array.isArray(c.colors) && c.colors.length && `- **Renkler:** ${c.colors.join(' ')}`,
            c.notes && `\n${c.notes}`,
          ]
            .filter(Boolean)
            .join('\n');
        })
        .join('\n\n'),
  ],
  color: [
    'Renk paleti',
    'Panolarda hiç renk kartı yok.',
    l => {
      const seen = new Set<string>();
      const rows = l.filter(c => /^#[0-9a-f]{6}$/i.test(c.color || '') && !seen.has(c.color.toUpperCase()) && seen.add(c.color.toUpperCase()));
      return (
        '| Renk | Ad | Pano |\n| --- | --- | --- |\n' +
        rows.map(c => `| ${c.color.toUpperCase()} | ${cell(c.name || c.color)} | ${cell(c._board)} |`).join('\n')
      );
    },
  ],
  title: [
    'Dallar',
    'Panolarda hiç dal kartı yok.',
    l =>
      l
        .filter(c => !c.root && String(c.text || '').trim())
        .map(c => `- ${cell(c.text).trim()}`)
        .join('\n'),
  ],
  todo: [
    'Yapılacaklar',
    'Panolarda hiç yapılacaklar listesi yok.',
    l =>
      l
        .map(
          c =>
            `**${c.title || 'Yapılacaklar'}**\n` +
            (c.items || [])
              .filter((it: any) => String(it.text || '').trim())
              .map((it: any) => `- [${it.done ? 'x' : ' '}] ${it.text.trim()}`)
              .join('\n'),
        )
        .join('\n\n'),
  ],
};

type Tab = 'doc' | 'features' | 'experience' | 'economy' | 'content' | 'basics';
const TABS: [Tab, string, React.ElementType][] = [
  ['doc', 'Belge', PhDoc],
  ['features', 'Özellikler', PhFeat],
  ['experience', 'Oyuncu deneyimi', PhExp],
  ['economy', 'Ekonomi ve tablolar', PhEco],
  ['content', 'İçerik bütçesi', PhContent],
  ['basics', 'Temeller', PhBasics],
];
const LS_TAB = 'moganbox-doc-tab';
type SyncedGdd = ReturnType<typeof useSyncedDoc<Gdd>>;

/** Tasarım belgesi: üstte sekmeler, altında yazı editörü ya da tasarımcı araçları. Hepsi aynı belgeyi (belge 1) paylaşır. */
export function DocView({ readOnly }: { readOnly: boolean }) {
  const doc = useSyncedDoc<Gdd>({
    docId: 1,
    clean: gddClean,
    template: gddTemplate,
    merge: gddMerge,
    readOnly,
    onConflict: () => toast.info('Belge başka bir yerde de değişmiş; değişikliklerin birleştirildi.'),
    onError: m => toast.error(m),
  });
  const barTabs = useMedia('(min-width: 1280px)');
  const { evo } = useMotionPrefs();
  const [tab, setTabState] = useState<Tab>(() => {
    try {
      const v = localStorage.getItem(LS_TAB) as Tab;
      return TABS.some(t => t[0] === v) ? v : 'doc';
    } catch {
      return 'doc';
    }
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      localStorage.setItem(LS_TAB, t);
    } catch {
      /* yok */
    }
  };
  const [cur, setCur] = useState('');
  const [tasks, setTasks] = useState<TaskBoard | null>(null);
  const refresh = () => {
    loadTasks()
      .then(setTasks)
      .catch(() => {});
  };
  useEffect(() => {
    refresh();
    window.addEventListener('moganbox-tasks-changed', refresh);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 45000);
    return () => {
      window.removeEventListener('moganbox-tasks-changed', refresh);
      window.clearInterval(t);
    };
  }, []);
  const d = doc.data;
  if (!d && doc.error) return <ErrorState title="Belge yüklenemedi" message={doc.error} onRetry={doc.retry} />;
  if (!d)
    return (
      <div className="grid h-full place-items-center text-sm text-muted-foreground">
        <span className="animate-pulse">Yükleniyor…</span>
      </div>
    );
  const openSec = (id: string) => {
    setCur(id);
    setTab('doc');
  };
  const p = { g: d, up: doc.update, readOnly, tasks, openSec };
  return (
    <div className="flex h-full flex-col gap-3 lg:gap-2">
      <PageHeader title="Tasarım belgesi" desc={d.title}>
        {barTabs && <ViewTabs label="Tasarım belgesi bölümleri" value={tab} onChange={setTab} items={TABS} className="mr-auto" compact={evo} />}
      </PageHeader>
      {!barTabs && (
        <div className="flex shrink-0 items-center gap-2">
          <ViewTabs label="Tasarım belgesi bölümleri" value={tab} onChange={setTab} items={TABS} />
          <div className="flex-1" />
          <SaveDot state={doc.state} />
        </div>
      )}
      {barTabs && <SaveDot state={doc.state} />}
      {tab === 'doc' ? (
        <div className="min-h-0 flex-1">
          <DocEditor doc={doc} readOnly={readOnly} cur={cur} setCur={setCur} tasks={tasks} refreshTasks={refresh} />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-24 scrollbar-thin">
          {tab === 'features' && <FeaturesTab {...p} />}
          {tab === 'experience' && <ExperienceTab {...p} />}
          {tab === 'economy' && <EconomyTab g={d} up={doc.update} readOnly={readOnly} />}
          {tab === 'content' && <ContentTab {...p} />}
          {tab === 'basics' && <BasicsTab {...p} />}
        </div>
      )}
    </div>
  );
}

/** [[Bölüm adı]] bağlantıları ve sözlük terimleri önizlemede tıklanır / açıklanır. */
function decorate(body: string, g: Gdd) {
  const byTitle = new Map(g.sections.map(x => [x.title.trim().toLocaleLowerCase('tr'), x.id]));
  let out = body.replace(/\[\[([^\]\n]{1,120})\]\]/g, (_m, t: string) => {
    const id = byTitle.get(t.trim().toLocaleLowerCase('tr'));
    return id ? `[${t}](#sec:${id})` : `[${t}](#missing:)`;
  });
  const terms = (g.glossary || []).filter(t => t.term.trim().length >= 2);
  if (terms.length) {
    let fence = false;
    out = out
      .split('\n')
      .map(l => {
        if (/^\s*```/.test(l)) {
          fence = !fence;
          return l;
        }
        if (fence || /^\s*\|/.test(l) || /^\s*#/.test(l)) return l;
        // Bağlantı ve görsel sözdiziminin içine dokunmadan, yalnızca düz metin parçalarında terimleri işaretle
        return l
          .split(/(!?\[[^\]]*\]\([^)]*\)|`[^`]*`)/)
          .map((part, i) => {
            if (i % 2) return part;
            for (const t of terms) {
              const re = new RegExp(`(^|[^\\p{L}])(${t.term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}])`, 'iu');
              part = part.replace(re, (_m, a, w) => `${a}[${w}](#term:${t.id})`);
            }
            return part;
          })
          .join('');
      })
      .join('\n');
  }
  return out;
}

function DocEditor({
  doc,
  readOnly,
  cur,
  setCur,
  tasks,
  refreshTasks,
}: {
  doc: SyncedGdd;
  readOnly: boolean;
  cur: string;
  setCur: (id: string) => void;
  tasks: TaskBoard | null;
  refreshTasks: () => void;
}) {
  const { me } = useApp();
  const d = doc.data;
  const [pane, setPane] = useState<Pane>(() => {
    try {
      const v = localStorage.getItem(LS_PANE);
      return v === 'write' || v === 'preview' || v === 'rich' ? v : 'split';
    } catch {
      return 'split';
    }
  });
  const [sideOpen, setSideOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const ed = useRef<HTMLTextAreaElement>(null);
  const rich = useRef<RichHandle>(null);
  useEffect(() => {
    try {
      localStorage.setItem(LS_PANE, pane);
    } catch {
      /* yok */
    }
  }, [pane]);
  useEffect(() => {
    if (d && !d.sections.some(s => s.id === cur)) setCur(d.sections[0]?.id || '');
  }, [d, cur, setCur]);

  const sec = d?.sections.find(s => s.id === cur) || null;
  const setSec = (fn: (s: Section) => void) => {
    if (sec)
      doc.update(x => {
        const s = x.sections.find(y => y.id === sec.id);
        if (s) {
          fn(s);
          s.updated = new Date().toISOString();
        }
      }, sec.id);
  };
  const [q, setQ] = useState('');
  const [healthOpen, setHealthOpen] = useState(false);
  const [linkQ, setLinkQ] = useState<string | null>(null);
  const [pickImg, setPickImg] = useState<any[] | null>(null);
  const taskTouched = useMemo(() => {
    const m: Record<string, string> = {};
    for (const t of tasks?.tasks || [])
      if (t.feat) {
        const at = t.doneAt || t.created;
        if (at > (m[t.feat] || '')) m[t.feat] = at;
      }
    return m;
  }, [tasks]);
  const h = useMemo(() => (d ? health(d, taskTouched) : { pct: 0, items: [] }), [d, taskTouched]);
  const hits = useMemo(() => {
    if (!d || q.trim().length < 2) return null;
    const n = q.trim().toLocaleLowerCase('tr');
    return d.sections
      .map(x => {
        const text = `${x.title}\n${x.body}\n${
          x.feature
            ? Object.values(x.feature)
                .filter(v => typeof v === 'string')
                .join('\n')
            : ''
        }`;
        const i = text.toLocaleLowerCase('tr').indexOf(n);
        return i < 0 ? null : { s: x, snip: text.slice(Math.max(0, i - 30), i + 60).replace(/\n/g, ' ') };
      })
      .filter(Boolean) as { s: Section; snip: string }[];
  }, [d, q]);
  const jumpTo = (id: string, needle?: string) => {
    setCur(id);
    setSideOpen(false);
    if (!needle) return;
    setTimeout(() => {
      const el = ed.current;
      if (!el) return;
      const i = el.value.toLocaleLowerCase('tr').indexOf(needle.toLocaleLowerCase('tr'));
      if (i >= 0) {
        el.focus();
        el.setSelectionRange(i, i + needle.length);
        const line = el.value.slice(0, i).split('\n').length;
        el.scrollTop = Math.max(0, line * 28 - 120);
      }
    }, 120);
  };
  const putImages = async (files: File[]) => {
    for (const f of files) {
      try {
        const c = await uploadImage(f);
        if (c?.src) insert(`\n![${f.name.replace(/\.[^.]+$/, '').slice(0, 60)}](${c.src})\n`);
      } catch (e: any) {
        toast.error(e?.message || 'Görsel yüklenemedi.');
      }
    }
  };
  const setBody = (body: string) =>
    setSec(s => {
      s.body = body.slice(0, 200000);
      if (s.status === 'empty' && s.body.trim()) s.status = 'draft';
    });
  const shownPane: Pane = readOnly ? 'preview' : pane;

  /* yazma araçları: textarea'nın kendi geri al (Ctrl+Z) geçmişi korunur */
  const insert = (text: string) => {
    if (shownPane === 'rich') {
      rich.current?.insertMarkdown(text);
      return;
    }
    const el = ed.current;
    if (!el) return;
    el.focus();
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch {
      ok = false;
    }
    if (!ok) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
      setBody(el.value);
    }
  };
  const wrap = (pre: string, post: string, ph: string) => {
    const el = ed.current;
    if (!el) return;
    const a = el.selectionStart,
      t = el.value.slice(a, el.selectionEnd) || ph;
    insert(pre + t + post);
    el.setSelectionRange(a + pre.length, a + pre.length + t.length);
  };
  const lines = (re: RegExp, pre: string) => {
    const el = ed.current;
    if (!el) return;
    const v = el.value,
      a = el.selectionStart ? v.lastIndexOf('\n', el.selectionStart - 1) + 1 : 0;
    let e = v.indexOf('\n', el.selectionEnd);
    if (e < 0) e = v.length;
    const ls = v.slice(a, e).split('\n');
    const all = ls.every(l => re.test(l) || !l.trim());
    const out = ls.map(l => (!l.trim() ? l : all ? l.replace(re, '') : pre + l.replace(/^(#{1,4}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, ''))).join('\n');
    el.focus();
    el.setSelectionRange(a, e);
    insert(out);
    el.setSelectionRange(a, a + out.length);
  };
  const FMT: [string, typeof Bold, string, () => void][] = [
    ['b', Bold, 'Kalın (Ctrl+B)', () => wrap('**', '**', 'kalın metin')],
    ['i', Italic, 'İtalik (Ctrl+I)', () => wrap('*', '*', 'italik metin')],
    ['h', Heading2, 'Ara başlık', () => lines(/^#{1,4}\s+/, '## ')],
    ['ul', List, 'Madde listesi', () => lines(/^[-*+]\s+(?!\[[ xX]\])/, '- ')],
    ['task', ListChecks, 'Görev ya da açık soru', () => lines(/^[-*+]\s+\[[ xX]\]\s+/, '- [ ] ')],
    ['quote', Quote, 'Alıntı', () => lines(/^>\s?/, '> ')],
    ['link', Link2, 'Bağlantı (Ctrl+K)', () => wrap('[', '](https://)', 'bağlantı metni')],
    ['table', Table2, 'Tablo', () => insert('\n| Başlık | Açıklama |\n| --- | --- |\n|  |  |\n')],
    ['mermaid', Workflow, 'Diyagram (akış şeması)', () => insert('\n```mermaid\n' + MERMAID_SAMPLE + '\n```\n')],
  ];
  const linkHits =
    linkQ === null || !d ? [] : d.sections.filter(x => x.id !== cur && x.title.toLocaleLowerCase('tr').includes(linkQ.toLocaleLowerCase('tr'))).slice(0, 6);
  const pickLink = (title: string) => {
    const el = ed.current;
    if (!el) return;
    const before = el.value.slice(0, el.selectionStart),
      m = before.match(/\[\[([^\]\n]*)$/);
    if (!m) return;
    el.setSelectionRange(el.selectionStart - m[1].length, el.selectionStart);
    insert(title + ']]');
    setLinkQ(null);
  };
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.ctrlKey || e.metaKey,
      el = e.currentTarget;
    if (linkQ !== null && linkHits.length && (e.key === 'Enter' || e.key === 'Tab')) {
      e.preventDefault();
      pickLink(linkHits[0].title);
      return;
    }
    if (linkQ !== null && e.key === 'Escape') {
      e.preventDefault();
      setLinkQ(null);
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && ['b', 'i', 'k'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      e.stopPropagation();
      FMT.find(f => f[0] === ({ b: 'b', i: 'i', k: 'link' } as any)[e.key.toLowerCase()])![3]();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && el.selectionStart === el.selectionEnd) {
      const v = el.value,
        p = el.selectionStart,
        ls = p ? v.lastIndexOf('\n', p - 1) + 1 : 0,
        line = v.slice(ls, p);
      const m = line.match(/^(\s*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|(\d+)([.)])\s+|>\s?)/);
      if (!m) return;
      e.preventDefault();
      if (!line.slice(m[0].length).trim()) {
        el.setRangeText('', ls, p, 'start');
        el.setSelectionRange(ls, ls);
        setBody(el.value);
        return;
      }
      insert('\n' + (m[3] ? m[1] + (Number(m[3]) + 1) + m[4] + ' ' : m[1] + m[2].replace(/\[[xX]\]/, '[ ]')));
    }
  };

  const toggleTask = (n: number, on: boolean) => {
    if (!sec || readOnly) return;
    const ls = sec.body.split('\n');
    let k = -1,
      fence = false;
    for (let i = 0; i < ls.length; i++) {
      if (/^\s*```/.test(ls[i])) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      const m = ls[i].match(/^((?:\s*>\s?)*\s*[-*+]\s+)\[( |x|X)\]/);
      if (m && ++k === n) {
        ls[i] = m[1] + (on ? '[x]' : '[ ]') + ls[i].slice(m[0].length);
        break;
      }
    }
    setBody(ls.join('\n'));
  };

  const insertFrom = async (type: string) => {
    const [name, none, fmt] = SOURCES[type];
    try {
      const r = await api<{ cards: any[] }>('cards_by_type', { query: { type } });
      const text = r.cards?.length ? fmt(r.cards).trim() : '';
      if (!text) {
        toast(none);
        return;
      }
      if (pane === 'preview') setPane('split');
      setTimeout(() => {
        const el = ed.current;
        if (!el) return;
        if (document.activeElement !== el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
        const before = el.value.slice(0, el.selectionStart);
        insert((!before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') + text + '\n');
        toast.success(`${name}: ${r.cards.length} kart belgeye eklendi.`);
      }, 50);
    } catch (e: any) {
      if (e.message !== 'auth') toast.error(e.message);
    }
  };

  const addSection = () => {
    const id = 's' + uid();
    doc.update(x => {
      const k = x.sections.findIndex(s => s.id === cur);
      x.sections.splice(k < 0 ? x.sections.length : k + 1, 0, { id, title: 'Yeni bölüm', hint: '', status: 'empty', body: '' });
    });
    setCur(id);
    setTimeout(() => {
      const t = document.getElementById('sec-title') as HTMLInputElement | null;
      t?.focus();
      t?.select();
    }, 80);
  };
  const cmdRef = useRef<(c: string) => void>(() => {});
  cmdRef.current = c => {
    if (!d) return;
    if (c === 'new-section' && !readOnly) addSection();
    if (c === 'export-doc') download('oyun-tasarim-belgesi.md', gddMarkdown(d), 'text/markdown');
    if (c === 'export-doc-pdf') pdfToast(() => gddPdf(d, me.user));
  };
  useEffect(() => onCmd(c => cmdRef.current(c)), []);

  const stats = useMemo(() => {
    if (!d) return { pct: 0, done: 0, words: 0 };
    const n = d.sections.length || 1;
    return {
      pct: Math.round((d.sections.reduce((a, s) => a + STATUS_SCORE[s.status], 0) / n) * 100),
      done: d.sections.filter(s => s.status === 'done').length,
      words: d.sections.reduce((a, s) => a + wordsOf(s.body), 0),
    };
  }, [d]);

  if (!d) return null;
  const k = sec ? d.sections.indexOf(sec) : -1;
  const backlinks = sec
    ? d.sections.filter(x => x.id !== sec.id && sec.title.trim() && x.body.toLocaleLowerCase('tr').includes(`[[${sec.title.trim().toLocaleLowerCase('tr')}]]`))
    : [];
  let taskN = 0;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="grid gap-2.5 border-b border-foreground/[.07] p-3">
        <Textarea
          value={d.title}
          readOnly={readOnly}
          rows={2}
          maxLength={160}
          aria-label="Belge adı"
          onChange={e =>
            doc.update(x => {
              x.title = e.target.value.replace(/\s*\n+\s*/g, ' ');
            })
          }
          className={cn(
            'resize-none border-transparent bg-transparent px-1.5 text-base font-semibold leading-snug shadow-none hover:bg-muted focus-visible:bg-card',
            'evo:[&:not(:focus-visible)]:hover:bg-transparent evodark:[&:not(:focus-visible)]:bg-transparent evodark:[&:not(:focus-visible)]:hover:bg-transparent',
          )}
        />
        <div className="grid gap-1.5 px-1.5">
          <Progress value={stats.pct} />
          <div className="text-[12.5px] text-muted-foreground">
            %{stats.pct} hazır · {stats.done}/{d.sections.length} bölüm tamam
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHealthOpen(o => !o)}
          aria-expanded={healthOpen}
          data-health
          className={cn(
            'flex items-center gap-2 rounded-[12px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors',
            h.items.length ? 'bg-warning/[.12] hover:bg-warning/[.18]' : 'bg-success/[.1]',
          )}
        >
          <PhHealth weight="fill" className={cn('size-4 shrink-0', h.items.length ? 'text-warning' : 'text-success-fg')} />
          <span className="flex-1">{h.items.length ? `Belge sağlığı: ${h.items.length} madde` : 'Belge sağlıklı'}</span>
          <ChevronDown className={cn('size-3.5 opacity-60 transition-transform', healthOpen && 'rotate-180')} />
        </button>
        {healthOpen && h.items.length > 0 && (
          <div className="grid max-h-56 gap-0.5 overflow-y-auto scrollbar-thin">
            {h.items.map((it, i) => (
              <button
                key={i}
                type="button"
                disabled={!it.sec}
                onClick={() => it.sec && jumpTo(it.sec)}
                className="rounded-[8px] px-2 py-1.5 text-left text-[12.5px] text-secondary-foreground hover:bg-muted disabled:hover:bg-transparent"
              >
                <span
                  className={cn(
                    'mr-1.5 inline-block size-1.5 rounded-full align-middle',
                    it.kind === 'nopillar' || it.kind === 'stale' ? 'bg-destructive' : 'bg-warning',
                  )}
                />
                {it.text}
              </button>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 rounded-[12px] bg-foreground/[.05] px-2.5 focus-within:ring-2 focus-within:ring-ring">
          <PhSearch className="size-4 shrink-0 text-muted-foreground" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Belgede ara"
            aria-label="Belgede ara"
            className="h-9 min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      {hits && (
        <div className="grid gap-0.5 border-b border-foreground/[.07] p-2" aria-label="Arama sonuçları">
          {!hits.length && <span className="px-2 py-1.5 text-[12.5px] text-muted-foreground">Bulunamadı.</span>}
          {hits.map(x => (
            <button
              key={x.s.id}
              type="button"
              onClick={() => jumpTo(x.s.id, q.trim())}
              className="grid gap-0.5 rounded-[10px] px-2.5 py-1.5 text-left hover:bg-muted"
            >
              <span className="truncate text-[13px] font-semibold">{x.s.title}</span>
              <span className="truncate text-[12.5px] text-muted-foreground">…{x.snip}…</span>
            </button>
          ))}
        </div>
      )}
      <nav className="min-h-0 flex-1 overflow-y-auto p-2 scrollbar-thin" aria-label="Bölümler">
        {d.sections.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setCur(s.id);
              setSideOpen(false);
              setConfirmDel(false);
            }}
            aria-current={s.id === cur ? 'true' : undefined}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted lg:gap-2 lg:rounded-[7px] lg:py-1.5 lg:text-[13px]',
              s.id === cur && 'bg-accent font-semibold text-accent-foreground hover:bg-accent',
              evoSelected(s.id === cur),
              'evo:transition-colors evo:duration-[var(--dur-press)] evo:ease-[ease]',
            )}
          >
            <span className={cn('w-5 shrink-0 text-right text-[12.5px] tabular-nums', s.id === cur ? 'text-accent-foreground' : 'text-muted-foreground')}>
              {i + 1}
            </span>
            <span className={cn('size-2.5 shrink-0 rounded-full', DOT[s.status])} title={statusLabel(s.status)} />
            <span className={cn('min-w-0 flex-1 truncate', s.feature?.scope === 'cut' && 'text-muted-foreground line-through')}>
              {s.title || 'Adsız bölüm'}
            </span>
            {s.kind === 'feature' && <PhFeat weight="fill" className="size-3.5 shrink-0 text-primary" aria-label="Özellik kartı" />}
            {s.body.trim() && <span className="text-[11.5px] tabular-nums text-muted-foreground">{wordsOf(s.body)}</span>}
          </button>
        ))}
      </nav>
      <div className="flex items-center justify-between gap-2 border-t p-3 text-[12.5px] text-muted-foreground">
        <span>{stats.words.toLocaleString('tr-TR')} kelime</span>
        {!readOnly && (
          <Button size="sm" variant="soft" onClick={addSection}>
            <Plus />
            Bölüm
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full gap-3 lg:gap-2">
      <aside className="ui-card hidden w-72 shrink-0 overflow-hidden md:block lg:w-64">{sidebar}</aside>
      <Dialog open={sideOpen} onOpenChange={setSideOpen}>
        <DialogContent title="Bölümler" className="max-w-[320px] p-0 [&>div:last-child]:p-0">
          {sidebar}
        </DialogContent>
      </Dialog>

      <div className="ui-card flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-foreground/[.07] px-3 py-2.5 scrollbar-thin sm:px-4 lg:min-h-10 lg:px-2.5 lg:py-1.5">
          <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setSideOpen(true)} aria-label="Bölümler">
            <ListTree />
          </Button>
          {sec && !readOnly && (
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" className="shrink-0">
                  <span className={cn('size-2.5 rounded-full', DOT[sec.status])} />
                  {statusLabel(sec.status)}
                  <ChevronDown className="!size-3.5 opacity-60" />
                </Button>
              </MenuTrigger>
              <MenuContent align="start" className="min-w-[180px]">
                <MenuLabel>Bölüm durumu</MenuLabel>
                {STATUS.map(([v, n]) => (
                  <MenuItem
                    key={v}
                    onSelect={() =>
                      setSec(s => {
                        s.status = v;
                      })
                    }
                  >
                    <span className={cn('ml-0.5 size-2.5 rounded-full', DOT[v])} />
                    {n}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          )}
          {!readOnly && (
            <Segmented
              className="hidden shrink-0 sm:inline-flex"
              value={pane}
              onChange={setPane}
              options={[
                ['rich', 'Zengin'],
                ['write', 'Yaz'],
                ['split', 'Yan yana'],
                ['preview', 'Önizle'],
              ]}
            />
          )}
          {!readOnly && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="sm:hidden"
              onClick={() => setPane(p => (p === 'preview' ? 'write' : 'preview'))}
              aria-label="Yaz / önizle"
            >
              {pane === 'preview' ? <PenLine /> : <Eye />}
            </Button>
          )}
          {!readOnly && shownPane !== 'preview' && shownPane !== 'rich' && (
            <div className="mx-1 flex shrink-0 items-center gap-0.5 border-l pl-2" onPointerDown={e => e.preventDefault()}>
              {FMT.map(([id, Icon, label, run]) => (
                <Tip key={id} label={label}>
                  <Button variant="ghost" size="icon-sm" onClick={run} aria-label={label}>
                    <Icon />
                  </Button>
                </Tip>
              ))}
            </div>
          )}
          <div className="flex-1" />
          {!readOnly && (
            <Menu>
              <MenuTrigger asChild>
                <Button variant="outline" size="sm" className="shrink-0" aria-label="Panodan ekle">
                  <Import />
                  <span className="hidden lg:inline">Panodan ekle</span>
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuLabel>Panolardan aktar</MenuLabel>
                <MenuItem
                  onSelect={() =>
                    api<{ cards: any[] }>('cards_by_type', { query: { type: 'image' } })
                      .then(r => setPickImg((r.cards || []).filter(c => c.src)))
                      .catch(e => toast.error(e.message))
                  }
                >
                  <PhImage />
                  Görsel seç…
                </MenuItem>
                <MenuItem onSelect={() => insertFrom('creature')}>Yaratıklar</MenuItem>
                <MenuItem onSelect={() => insertFrom('color')}>Renk paleti (tablo)</MenuItem>
                <MenuItem onSelect={() => insertFrom('title')}>Dallar (fikir başlıkları)</MenuItem>
                <MenuItem onSelect={() => insertFrom('todo')}>Yapılacaklar</MenuItem>
              </MenuContent>
            </Menu>
          )}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Belge menüsü">
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>
              {!readOnly && (
                <>
                  <MenuItem onSelect={addSection}>
                    <Plus />
                    Yeni bölüm ekle
                  </MenuItem>
                  {sec && !sec.feature && (
                    <MenuItem
                      onSelect={() =>
                        setSec(x => {
                          x.kind = 'feature';
                          x.feature = emptyFeature();
                        })
                      }
                    >
                      <PhFeat />
                      Özellik kartına çevir
                    </MenuItem>
                  )}
                  {sec?.feature && (
                    <MenuItem
                      onSelect={() =>
                        setSec(x => {
                          delete x.kind;
                          delete x.feature;
                        })
                      }
                    >
                      <PhFeat />
                      Özellik kartını kaldır
                    </MenuItem>
                  )}
                  <MenuItem
                    disabled={k <= 0}
                    onSelect={() =>
                      doc.update(x => {
                        [x.sections[k - 1], x.sections[k]] = [x.sections[k], x.sections[k - 1]];
                      })
                    }
                  >
                    <ArrowUp />
                    Bölümü yukarı taşı
                  </MenuItem>
                  <MenuItem
                    disabled={k < 0 || k >= d.sections.length - 1}
                    onSelect={() =>
                      doc.update(x => {
                        [x.sections[k + 1], x.sections[k]] = [x.sections[k], x.sections[k + 1]];
                      })
                    }
                  >
                    <ArrowDown />
                    Bölümü aşağı taşı
                  </MenuItem>
                  <MenuSeparator />
                </>
              )}
              <MenuItem onSelect={() => pdfToast(() => gddPdf(d, me.user))}>
                <FilePdf />
                PDF olarak indir
              </MenuItem>
              <MenuItem onSelect={() => download('oyun-tasarim-belgesi.md', gddMarkdown(d), 'text/markdown')}>
                <FileDown />
                Markdown olarak indir
              </MenuItem>
              {!readOnly && (
                <>
                  <MenuSeparator />
                  <MenuItem danger disabled={d.sections.length < 2} onSelect={() => setConfirmDel(true)}>
                    <Trash2 />
                    Bölümü sil…
                  </MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>
        </div>

        {sec ? (
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            <div className={cn('mx-auto grid gap-3 px-4 pb-10 pt-6 sm:px-8 lg:px-6 lg:pt-4', shownPane === 'split' ? 'max-w-[1320px]' : 'max-w-3xl')}>
              <input
                id="sec-title"
                value={sec.title}
                readOnly={readOnly}
                maxLength={120}
                aria-label="Bölüm başlığı"
                onChange={e =>
                  setSec(s => {
                    s.title = e.target.value;
                  })
                }
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    ed.current?.focus();
                  }
                }}
                className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none lg:text-[22px]"
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
                <Badge tone={sec.status === 'done' ? 'success' : sec.status === 'draft' ? 'warning' : sec.status === 'review' ? 'default' : 'muted'}>
                  {statusLabel(sec.status)}
                </Badge>
                <span>{wordsOf(sec.body)} kelime</span>
                {sec.updated && <span>son değişiklik {new Date(sec.updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}</span>}
                {sec.hint && !sec.feature && <span className="basis-full">{sec.hint}</span>}
              </div>
              {sec.status === 'review' && (
                <div className="rounded-[10px] bg-primary/[.06] px-4 py-3 text-[13px]">
                  <div className="mb-1 font-semibold">İnceleme soruları</div>
                  <ul className="grid list-disc gap-0.5 pl-5 text-secondary-foreground">
                    {REVIEW_CHECKS.map(c => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
              {sec.feature && <FeatureCard g={d} sec={sec} up={doc.update} readOnly={readOnly} tasks={tasks} onTasks={refreshTasks} />}
              {sec.feature && <div className="mt-2 text-[13px] font-semibold text-muted-foreground">Ek notlar</div>}
              {confirmDel && (
                <div className="flex flex-wrap items-center gap-3 rounded-[8px] border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <span className="flex-1">“{sec.title || 'Adsız bölüm'}” silinsin mi? Belge geçmişinden geri dönebilirsin.</span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>
                    Vazgeç
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      doc.update(x => {
                        x.sections = x.sections.filter(s => s.id !== sec.id);
                      });
                      setConfirmDel(false);
                      toast.success('Bölüm silindi.');
                    }}
                  >
                    <Trash2 />
                    Evet, sil
                  </Button>
                </div>
              )}
              {shownPane === 'rich' && (
                <RichEditor
                  key={sec.id}
                  ref={rich}
                  value={sec.body}
                  onChange={setBody}
                  onImages={putImages}
                  placeholder={sec.hint || 'Yazmaya başla…'}
                  className={sec.feature ? 'min-h-[220px]' : 'min-h-[calc(100dvh-330px)]'}
                />
              )}
              <div className={cn('grid gap-5', shownPane === 'split' && 'lg:grid-cols-2', shownPane === 'rich' && 'hidden')}>
                {shownPane !== 'preview' && shownPane !== 'rich' && (
                  <div className="relative">
                    <Textarea
                      ref={ed}
                      value={sec.body}
                      onKeyDown={onKey}
                      spellCheck
                      aria-label="Bölüm metni"
                      onChange={e => {
                        setBody(e.target.value);
                        const before = e.target.value.slice(0, e.target.selectionStart);
                        const m = before.match(/\[\[([^\]\n]{0,60})$/);
                        setLinkQ(m ? m[1] : null);
                      }}
                      onPaste={e => {
                        const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
                        if (files.length) {
                          e.preventDefault();
                          putImages(files);
                        }
                      }}
                      onDrop={e => {
                        const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
                        if (files.length) {
                          e.preventDefault();
                          putImages(files);
                        }
                      }}
                      onBlur={() => setTimeout(() => setLinkQ(null), 150)}
                      placeholder={'Yazmaya başla…\n\nMarkdown kullanabilirsin:\n## ara başlık\n- madde\n- [ ] açık soru ya da görev\n**kalın**  *italik*'}
                      className={cn(
                        'resize-none rounded-[8px] p-5 text-[15px] leading-7 shadow-card',
                        sec.feature ? 'min-h-[220px]' : 'min-h-[calc(100dvh-330px)]',
                        shownPane === 'split' &&
                          'evo:bg-transparent evo:shadow-none evo:hover:bg-transparent evo:focus-visible:bg-transparent evodark:bg-transparent evodark:hover:bg-transparent evodark:focus-visible:bg-transparent',
                        // Yeni hâl: yan yana kaynak Markdown, eş aralıklı 13 px
                        shownPane === 'split' && 'evo:font-mono evo:text-[13px] evo:leading-[1.7]',
                      )}
                    />
                    {linkQ !== null && linkHits.length > 0 && (
                      <div
                        role="listbox"
                        aria-label="Bölüm bağlantısı"
                        className="lg lg-thick absolute left-4 top-4 z-20 grid min-w-[240px] gap-0.5 rounded-[8px] p-1.5 shadow-lift"
                      >
                        <span className="px-2 py-1 text-[11.5px] text-muted-foreground">Bölüme bağlantı (Enter)</span>
                        {linkHits.map(x => (
                          <button
                            key={x.id}
                            type="button"
                            role="option"
                            aria-selected={false}
                            onMouseDown={e => {
                              e.preventDefault();
                              pickLink(x.title);
                            }}
                            className="rounded-[9px] px-2.5 py-1.5 text-left text-[13.5px] hover:bg-primary hover:text-primary-foreground"
                          >
                            {x.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {shownPane !== 'write' && shownPane !== 'rich' && (
                  <article
                    className={cn(
                      'md rounded-[10px] bg-foreground/[.035] p-5 dark:bg-white/[.05]',
                      EVO_CODE,
                      shownPane === 'split' && 'hidden max-h-[calc(100dvh-280px)] overflow-y-auto lg:block',
                      shownPane === 'split' &&
                        'evo:rounded-none evo:bg-transparent evodark:bg-transparent evo:lg:border-l evo:lg:border-foreground/[.07] evo:lg:pl-6',
                    )}
                    aria-label="Önizleme"
                  >
                    {sec.body.trim() ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        urlTransform={u => u}
                        components={{
                          pre: MdPre,
                          a: ({ node: _n, href, children, ...p }) => {
                            if (href?.startsWith('#sec:'))
                              return (
                                <a
                                  href={href}
                                  onClick={e => {
                                    e.preventDefault();
                                    jumpTo(href.slice(5));
                                  }}
                                  className="font-medium text-primary underline decoration-primary/40 underline-offset-2"
                                >
                                  {children}
                                </a>
                              );
                            if (href?.startsWith('#missing:'))
                              return (
                                <span className="rounded bg-destructive/10 px-1 text-destructive-fg" title="Bu adla bir bölüm yok">
                                  {children}
                                </span>
                              );
                            if (href?.startsWith('#term:')) {
                              const t = d.glossary?.find(x => x.id === href.slice(6));
                              return (
                                <abbr
                                  title={t?.def || ''}
                                  className="cursor-help no-underline decoration-dotted underline-offset-4 [text-decoration-line:underline]"
                                >
                                  {children}
                                </abbr>
                              );
                            }
                            return (
                              <a href={href} {...p} target="_blank" rel="noopener noreferrer">
                                {children}
                              </a>
                            );
                          },
                          img: ({ node: _n, src, alt }) =>
                            typeof src === 'string' && /^api\.php\?action=image&f=[\w.-]+$/.test(src) ? (
                              <img src={src} alt={alt || ''} loading="lazy" className="my-3 max-h-[420px] rounded-[8px]" />
                            ) : (
                              <span className="text-muted-foreground">[görsel: {alt}]</span>
                            ),
                          input: ({ node: _n, ...p }) => {
                            if (p.type !== 'checkbox') return <input {...p} />;
                            const n = taskN++;
                            return (
                              <input
                                type="checkbox"
                                checked={!!p.checked}
                                disabled={readOnly}
                                onChange={e => toggleTask(n, e.target.checked)}
                                aria-label="Görev"
                                className="cursor-pointer"
                              />
                            );
                          },
                        }}
                      >
                        {decorate(sec.body, d)}
                      </ReactMarkdown>
                    ) : (
                      <p className="italic text-muted-foreground">{readOnly ? 'Bu bölüm henüz yazılmadı.' : sec.hint || 'Bu bölüm henüz boş.'}</p>
                    )}
                  </article>
                )}
              </div>
              {backlinks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
                  Bu bölüme bağlantı verenler:
                  {backlinks.map(x => (
                    <button
                      key={x.id}
                      type="button"
                      onClick={() => jumpTo(x.id)}
                      className="rounded-full bg-foreground/[.05] px-2.5 py-0.5 font-medium text-foreground hover:bg-foreground/[.09]"
                    >
                      {x.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
            <Columns2 className="mb-2 size-6" />
            Bölüm yok
          </div>
        )}
        <Dialog
          open={!!pickImg}
          onOpenChange={o => {
            if (!o) setPickImg(null);
          }}
        >
          {pickImg && (
            <DialogContent title="Panodan görsel" description="Tıkla, imlecin olduğu yere eklensin.">
              {!pickImg.length ? (
                <p className="text-[13px] text-muted-foreground">Panolarda görsel yok.</p>
              ) : (
                <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                  {pickImg.slice(0, 60).map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        insert(
                          `\n![${String(c.kind || c.title || c.desc || 'Görsel')
                            .slice(0, 60)
                            .replace(/[[\]]/g, '')}](${c.src})\n`,
                        );
                        setPickImg(null);
                      }}
                      className="aspect-video overflow-hidden rounded-[10px] bg-foreground/[.05] hover:ring-2 hover:ring-primary"
                    >
                      <img src={c.src} alt="" loading="lazy" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </DialogContent>
          )}
        </Dialog>
      </div>
    </div>
  );
}

/**
 * Finans, kurumsal banka görünümü (?evo=1). Tasarım: docs/superpowers/specs/2026-11-26-finans-banka-design.md
 * Beceriler: impeccable (operate: tanıdık denetimler, vurgu yalnız asıl eylemde), dataviz (para hizası, orantılı büyük rakam),
 * apple-design (az malzeme, sakin), emil-design-eng (sık ekranda animasyon yok).
 * Sunucu ve veri değişmez; her şey FinData'dan hesaplanır (model.ts: groupByDay, runningBalances, cashTrend, steps, instructionGroups).
 */
import { useMemo, type ReactNode } from 'react';
import { ArrowRight, CaretDown, Check, MagnifyingGlass, SealCheck, X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { chip, SEARCH } from '@/components/ui/filter';
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { AccountIcon } from './parts';
import {
  balance,
  CASH_PREFIXES,
  KIND_NAMES,
  money,
  statusName,
  steps,
  TYPE_NAMES,
  TYPE_ORDER,
  type Account,
  type Day,
  type Entry,
  type FinData,
  type Filter,
  type Kind,
} from './model';

const MINUS = '−';
/** İşaretli tutar: gelir +, gider −, aktarım işaretsiz. Gerçek eksi (−) kullanılır. */
function signed(e: Entry) {
  const v = money(e.amount_try);
  return e.kind === 'income' ? '+' + v : e.kind === 'expense' ? MINUS + v : v;
}
const signedTry = (v: number) => (v > 0 ? '+' : v < 0 ? MINUS : '') + money(Math.abs(v));
const fmtDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const fmtShort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const day = (iso: string) => new Date(iso + 'T12:00:00');
const under = (c: string, code: string) => c === code || c.startsWith(code + '.');

/* ---------- hesaplar ---------- */
export type Wallet = { a: Account; bal: number; last: string | null };
/** Banka uygulamasındaki hesaplar: kasa, banka, ödeme hesapları ve kredi kartı (309); yaprak hesaplar, hareketi ya da bakiyesi olanlar. */
export function wallets(data: FinData): Wallet[] {
  const isLeaf = (a: Account) => !data.accounts.some(b => b.code.startsWith(a.code + '.'));
  const roots = [...CASH_PREFIXES, '309'];
  const last = new Map<string, string>();
  for (const e of data.entries)
    if (e.status !== 'cancelled') for (const c of [e.account_code, e.pay_code]) if ((last.get(c) || '') < e.date) last.set(c, e.date);
  const order = (c: string) => roots.findIndex(r => under(c, r));
  return data.accounts
    .filter(a => a.active && isLeaf(a) && roots.some(r => under(a.code, r)))
    .map(a => ({ a, bal: balance(data.accounts, a.code), last: last.get(a.code) || null }))
    .filter(w => w.bal !== 0 || w.last)
    .sort((x, y) => order(x.a.code) - order(y.a.code) || (x.a.code < y.a.code ? -1 : 1));
}

/** Toplam nakit kartı: sayfanın tek koyu yüzeyi (imza). Altında kart borcu düşülmüş net ve son 30 günün çizgisi. */
export function CashHero({ data, trend }: { data: FinData; trend: { date: string; value: number }[] }) {
  const cash = CASH_PREFIXES.reduce((s, c) => s + (data.accounts.some(a => a.code === c) ? balance(data.accounts, c) : 0), 0);
  const card = data.accounts.some(a => a.code === '309') ? balance(data.accounts, '309') : 0;
  const vals = trend.map(t => t.value);
  const min = Math.min(...vals),
    max = Math.max(...vals);
  const pts = trend.map((t, i) => `${(i / Math.max(1, trend.length - 1)) * 200},${max === min ? 20 : 36 - ((t.value - min) / (max - min)) * 32}`).join(' ');
  return (
    <section
      aria-label="Toplam nakit"
      className="flex min-w-0 flex-col gap-0.5 rounded-[12px] bg-[#0b1f3a] px-4 py-3.5 text-white shadow-[0_1px_2px_rgba(0,0,0,.12),0_8px_24px_-12px_rgba(11,31,58,.55)] dark:bg-[#10284a]"
    >
      <span className="text-[11.5px] font-medium text-white/70">Toplam nakit</span>
      <b className="whitespace-nowrap text-[26px] font-semibold leading-tight tracking-[-0.015em]">{(cash < 0 ? MINUS : '') + money(Math.abs(cash))}</b>
      <span className="text-[11.5px] text-white/75">
        {card > 0 ? `Kart borcu düşülünce ${(cash - card < 0 ? MINUS : '') + money(Math.abs(cash - card))}` : 'Kasa, bankalar ve ödeme hesapları'}
      </span>
      {trend.length > 1 && (
        <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="mt-auto h-9 w-full" aria-hidden>
          <polyline fill="none" stroke="#5ac8fa" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={pts} />
        </svg>
      )}
      <span className="sr-only">
        Son 30 gün: {money(trend[0]?.value || 0)} → {money(trend[trend.length - 1]?.value || 0)}
      </span>
    </section>
  );
}

/** Hesap kartları: tıklanınca o hesabın hareketleri açılır. */
export function AccountCards({ list, onOpen }: { list: Wallet[]; onOpen: (code: string) => void }) {
  return (
    <>
      {list.map(({ a, bal, last }) => {
        const debt = a.type === 'liability';
        return (
          <button
            key={a.code}
            type="button"
            onClick={() => onOpen(a.code)}
            className="surface group grid min-w-0 content-start gap-0.5 rounded-[12px] px-4 py-3.5 text-left transition-transform duration-[var(--dur-press)] ease-[var(--ease-out)] active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <AccountIcon icon={a.icon} type={a.type} size="sm" className="mb-2" />
            <span className="truncate text-[11.5px] font-medium text-muted-foreground">
              {a.code} · {a.name}
            </span>
            <b className="whitespace-nowrap text-[20px] font-semibold leading-tight tracking-[-0.01em]">
              {debt && bal > 0 ? MINUS + money(bal) : (bal < 0 ? MINUS : '') + money(Math.abs(bal))}
            </b>
            <span className="truncate text-[11.5px] text-muted-foreground">
              {debt ? 'Kart borcu' : last ? `Son hareket ${fmtShort.format(day(last))}` : 'Hareket yok'}
            </span>
            <span className="sr-only">, hareketlerini aç</span>
          </button>
        );
      })}
    </>
  );
}

/* ---------- adımlar ---------- */
/** Talimat → Ödendi → Onay. Onay kaydı kilitler, bu yüzden en sonda (kullanıcı kararı, spec "Adım sırası"). */
function StepDots({ e, className }: { e: Entry; className?: string }) {
  const s = steps(e);
  const items: [string, boolean][] = [
    ['Talimat', true],
    [e.kind === 'income' ? (s.paid ? 'Tahsil edildi' : 'Tahsil edilecek') : s.paid ? 'Ödendi' : 'Ödenecek', s.paid],
    ['Onay', s.approved],
  ];
  const label = s.current
    ? `Adım ${s.current} / 3: ${s.current === 2 ? statusName('pending', e.kind).toLowerCase() : 'onay bekliyor'}`
    : 'Tamamlandı ve onaylandı';
  return (
    <span className={cn('flex items-center gap-1.5 text-[11.5px] text-muted-foreground', className)} role="img" aria-label={label}>
      {items.map(([name, done], i) => (
        <span key={name} className="contents">
          {i > 0 && <span className="h-px w-3 bg-foreground/15" aria-hidden />}
          <span
            className={cn(
              'grid size-[18px] place-items-center rounded-full text-[11.5px] font-semibold',
              done ? 'bg-success text-white' : s.current === i + 1 ? 'bg-warning/[.2] text-warning-fg' : 'bg-foreground/[.08] text-muted-foreground',
            )}
            aria-hidden
          >
            {done ? <Check weight="bold" className="size-2.5" /> : i + 1}
          </span>
          <span aria-hidden className={cn(s.current === i + 1 && 'font-medium text-foreground')}>
            {name}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Kaydın durumu tek nokta ve metinle (renk tek başına anlam taşımaz). */
function state(e: Entry): { tone: 'ok' | 'warn' | 'info' | 'mute'; text: string } {
  if (e.status === 'cancelled') return { tone: 'mute', text: 'İptal' };
  if (e.status === 'pending') return { tone: 'info', text: statusName('pending', e.kind) };
  if (e.kind === 'transfer') return e.stamped_at ? { tone: 'ok', text: statusName('paid', e.kind) } : { tone: 'mute', text: 'Aktarım' };
  if (!e.files.length) return { tone: 'warn', text: 'Belge eksik' };
  if (!e.stamped_at) return { tone: 'warn', text: 'Onay bekliyor' };
  return { tone: 'ok', text: statusName('paid', e.kind) };
}
const DOT = { ok: 'bg-success', warn: 'bg-warning', info: 'bg-primary', mute: 'bg-foreground/30' };

/* ---------- ekstre ---------- */
type StatementProps = {
  days: Day[];
  byCode: Map<string, Account>;
  /** Tek hesap süzülünce işlem sonrası bakiye */
  balances?: Map<number, number> | null;
  active?: number | null;
  onOpen: (e: Entry) => void;
  /** Hareketler sekmesinde toplu seçim */
  selection?: { has: (id: number) => boolean; toggle: (id: number) => void };
  caption: string;
};
/** Banka ekstresi: günlere gruplu, iki satırlı kayıtlar. Gerçek tablo (gün = satır grubu) ekran okuyucu için. */
export function Statement({ days, byCode, balances, active, onOpen, selection, caption }: StatementProps) {
  const name = (c: string) => byCode.get(c)?.name || c;
  return (
    <table className="w-full border-separate border-spacing-0 text-[13px]">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only">
        <tr>
          {selection && (
            <th scope="col" className="hidden sm:table-cell">
              Seç
            </th>
          )}
          <th scope="col">Hesap</th>
          <th scope="col">Açıklama</th>
          <th scope="col">Tutar ve durum</th>
        </tr>
      </thead>
      {days.map(d => (
        <tbody key={d.date}>
          <tr>
            {selection && (
              <td className="sticky top-0 z-[1] hidden border-t border-foreground/[.06] bg-[hsl(var(--card))] [background-image:linear-gradient(hsl(var(--foreground)/.025),hsl(var(--foreground)/.025))] sm:table-cell" />
            )}
            <th
              scope="rowgroup"
              colSpan={2}
              className="sticky top-0 z-[1] border-t border-foreground/[.06] bg-[hsl(var(--card))] px-4 pb-1.5 pt-2.5 text-left text-[11.5px] font-semibold text-muted-foreground [background-image:linear-gradient(hsl(var(--foreground)/.025),hsl(var(--foreground)/.025))]"
            >
              {fmtDay.format(day(d.date))}
            </th>
            <td className="sticky top-0 z-[1] border-t border-foreground/[.06] bg-[hsl(var(--card))] px-4 pb-1.5 pt-2.5 text-right text-[11.5px] font-medium tabular-nums text-muted-foreground [background-image:linear-gradient(hsl(var(--foreground)/.025),hsl(var(--foreground)/.025))]">
              {d.net ? signedTry(d.net) : ''}
            </td>
          </tr>
          {d.items.map(e => {
            const acct = byCode.get(e.account_code);
            const st = state(e);
            const bal = balances?.get(e.id);
            const sub = [
              name(e.account_code),
              e.kind === 'transfer' ? `← ${name(e.pay_code)}` : name(e.pay_code),
              e.party,
              e.currency !== 'TRY' ? money(e.amount, e.currency) : null,
            ]
              .filter(Boolean)
              .join(' · ');
            const on = active === e.id;
            return (
              <tr
                key={e.id}
                onClick={() => onOpen(e)}
                className={cn(
                  'cursor-default [&>td]:border-t [&>td]:border-foreground/[.05]',
                  on ? 'bg-primary/[.08] dark:bg-primary/[.16]' : '[@media(hover:hover)]:hover:bg-foreground/[.03]',
                )}
              >
                {selection && (
                  <td className="hidden w-10 py-2.5 pl-4 sm:table-cell" onClick={ev => ev.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="size-4 accent-[hsl(var(--primary))]"
                      checked={selection.has(e.id)}
                      onChange={() => selection.toggle(e.id)}
                      aria-label={`${e.description} kaydını seç`}
                    />
                  </td>
                )}
                <td className={cn('w-12 py-2.5 pl-4', selection && 'sm:pl-1')}>{acct && <AccountIcon icon={acct.icon} type={acct.type} />}</td>
                <td className="max-w-0 py-2.5 pr-3">
                  <button
                    type="button"
                    onClick={ev => {
                      ev.stopPropagation();
                      onOpen(e);
                    }}
                    aria-pressed={on}
                    className="block max-w-full truncate rounded-[4px] text-left text-[13.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {e.description}
                  </button>
                  <span className="block truncate text-[11.5px] text-muted-foreground" title={sub}>
                    {sub}
                  </span>
                </td>
                <td className="whitespace-nowrap py-2.5 pr-4 text-right">
                  <span
                    className={cn(
                      'block text-[13.5px] font-semibold tabular-nums',
                      e.status === 'cancelled'
                        ? 'text-muted-foreground line-through'
                        : e.kind === 'income'
                          ? 'text-success-fg'
                          : e.kind === 'transfer' && 'text-muted-foreground',
                    )}
                  >
                    {signed(e)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <i className={cn('size-1.5 rounded-full', DOT[st.tone])} aria-hidden />
                    {bal != null ? (
                      <>
                        <span className="sr-only">{st.text}. </span>Bakiye <span className="tabular-nums">{(bal < 0 ? MINUS : '') + money(Math.abs(bal))}</span>
                      </>
                    ) : (
                      st.text
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

/* ---------- talimatlar ---------- */
/** Genel sekmesinin sağ sütunu: dikkat isteyen son kayıtlar (en çok 5). */
export function InstructionsRail({ list, onOpen, onAll, onPack }: { list: Entry[]; onOpen: (e: Entry) => void; onAll: () => void; onPack: () => void }) {
  return (
    <section aria-labelledby="fin-ins" className="surface flex min-w-0 flex-col overflow-hidden rounded-[12px]">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 id="fin-ins" className="text-[15px] font-semibold">
          Talimatlar
        </h2>
        {list.length > 0 && (
          <span className="rounded-full bg-warning/[.16] px-2 py-0.5 text-[11.5px] font-semibold text-warning-fg">{list.length} işlem bekliyor</span>
        )}
      </div>
      {list.length ? (
        <ul className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          {list.slice(0, 5).map(e => (
            <li key={e.id} className="border-t border-foreground/[.06]">
              <button
                type="button"
                onClick={() => onOpen(e)}
                className="grid w-full gap-1.5 px-4 py-3 text-left text-[13px] [@media(hover:hover)]:hover:bg-foreground/[.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <b className="truncate font-semibold">{e.description}</b>
                  <b className="whitespace-nowrap font-semibold tabular-nums">{signed(e)}</b>
                </span>
                <span className="truncate text-[11.5px] text-muted-foreground">
                  {fmtShort.format(day(e.date))} · {KIND_NAMES[e.kind]}
                  {e.kind !== 'transfer' && !e.files.length ? ' · belge eksik' : ''}
                </span>
                <StepDots e={e} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex flex-1 items-center gap-2 border-t border-foreground/[.06] px-4 py-6 text-[12.5px] text-muted-foreground">
          <SealCheck weight="fill" className="size-4 text-success" />
          Bekleyen talimat yok; hepsi ödendi ve onaylandı.
        </p>
      )}
      <div className="flex gap-2 border-t border-foreground/[.06] px-4 py-3">
        <Button size="sm" variant="secondary" onClick={onAll}>
          Gözden geçir
          <ArrowRight />
        </Button>
        <Button size="sm" variant="secondary" onClick={onPack}>
          Muhasebeci paketi
        </Button>
      </div>
    </section>
  );
}

/* ---------- süzgeç çubuğu ---------- */
const PERIODS: [Filter['period'], string][] = [
  ['all', 'Tüm zamanlar'],
  ['month', 'Bu ay'],
  ['prev', 'Geçen ay'],
  ['quarter', 'Bu çeyrek'],
  ['year', 'Bu yıl'],
];
const keepOpen = (fn: () => void) => (e: Event) => {
  e.preventDefault();
  fn();
};
/** Tek satırlık süzgeç çubuğu (Görevler'deki dil): arama, tür, dönem, hesap, durum, onay ve belge; seçili olanlar × ile kalkan haplar. */
export function FilterBar({
  f,
  set,
  data,
  counts,
  onClear,
  trailing,
}: {
  f: Filter;
  set: (p: Partial<Filter>) => void;
  data: FinData;
  counts: Record<string, number>;
  onClear: () => void;
  trailing?: ReactNode;
}) {
  const byCode = useMemo(() => new Map(data.accounts.map(a => [a.code, a])), [data.accounts]);
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.entries) for (const c of [e.account_code, e.pay_code]) m.set(c, (m.get(c) || 0) + 1);
    return m;
  }, [data.entries]);
  const groups = TYPE_ORDER.map(t => [t, data.accounts.filter(a => a.type === t && used.has(a.code))] as const).filter(([, l]) => l.length);
  const pill = (on: boolean) => cn('inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[12.5px] font-medium', chip(on));
  const x = <X weight="bold" className="size-3 opacity-60" />;
  const menuBtn = (label: string, on: boolean) => (
    <MenuTrigger asChild>
      <button type="button" className={pill(on)}>
        {label}
        <CaretDown weight="bold" className="size-3 opacity-60" />
      </button>
    </MenuTrigger>
  );
  const stateText = f.status !== 'all' ? (f.status === 'paid' ? 'Ödendi' : statusName(f.status, 'expense')) : null;
  return (
    <div
      role="toolbar"
      aria-label="Hareket süzgeçleri"
      className="flex items-center gap-1.5 overflow-x-auto px-4 py-2 scrollbar-thin sm:flex-wrap sm:overflow-visible"
    >
      <label className={cn('inline-flex h-7 w-44 shrink-0 items-center gap-1.5 rounded-full px-3 focus-within:ring-2 focus-within:ring-ring', SEARCH)}>
        <MagnifyingGlass className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={f.q}
          onChange={e => set({ q: e.target.value })}
          placeholder="Açıklama, kişi, etiket, tutar"
          aria-label="Hareketlerde ara"
          className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div role="radiogroup" aria-label="Tür" className="flex shrink-0 rounded-full bg-foreground/[.055] p-0.5 dark:bg-white/[.08]">
        {(['all', 'expense', 'income', 'transfer'] as (Kind | 'all')[]).map(k => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={f.kind === k}
            onClick={() => set({ kind: k })}
            className={cn(
              'h-6 rounded-full px-2.5 text-[12.5px] font-medium',
              f.kind === k ? 'bg-[hsl(var(--card))] font-semibold shadow-[0_1px_2px_rgba(0,0,0,.12)]' : 'text-secondary-foreground',
            )}
          >
            {k === 'all' ? 'Tümü' : KIND_NAMES[k]}
            <span className="ml-1 text-[11.5px] font-normal tabular-nums text-muted-foreground">{counts[k] ?? 0}</span>
          </button>
        ))}
      </div>
      <Menu>
        {menuBtn(PERIODS.find(p => p[0] === f.period)?.[1] || 'Dönem', f.period !== 'all')}
        <MenuContent align="start" className="w-48">
          <MenuRadioGroup value={f.period}>
            {PERIODS.map(([v, l]) => (
              <MenuRadioItem key={v} value={v} onSelect={() => set({ period: v })}>
                {l}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      <Menu>
        {menuBtn(f.account ? `${f.account} ${byCode.get(f.account)?.name || ''}` : 'Hesap', !!f.account)}
        <MenuContent align="start" className="max-h-[60vh] w-72 overflow-y-auto">
          <MenuRadioGroup value={f.account}>
            <MenuRadioItem value="" onSelect={() => set({ account: '' })}>
              Tüm hesaplar
            </MenuRadioItem>
            {groups.map(([t, l]) => (
              <div key={t}>
                <MenuSeparator />
                <MenuLabel>{TYPE_NAMES[t]}</MenuLabel>
                {l.map(a => (
                  <MenuRadioItem key={a.code} value={a.code} onSelect={() => set({ account: a.code })}>
                    <b className="w-12 shrink-0 font-semibold tabular-nums">{a.code}</b>
                    <span className="truncate">{a.name}</span>
                  </MenuRadioItem>
                ))}
              </div>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      <Menu>
        {menuBtn(stateText || 'Durum', !!stateText)}
        <MenuContent align="start" className="w-52">
          <MenuRadioGroup value={f.status}>
            {(
              [
                ['all', 'Her durum'],
                ['paid', 'Ödendi / tahsil edildi'],
                ['pending', 'Bekliyor'],
                ['cancelled', 'İptal'],
              ] as [Filter['status'], string][]
            ).map(([v, l]) => (
              <MenuRadioItem key={v} value={v} onSelect={() => set({ status: v })}>
                {l}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      <Menu>
        {menuBtn('Onay ve belge', f.stamp !== 'all' || f.files !== 'all' || f.currency !== 'all')}
        <MenuContent align="start" className="w-56">
          <MenuLabel>Onay</MenuLabel>
          <MenuRadioGroup value={f.stamp}>
            {(
              [
                ['all', 'Onaylı ve onaysız'],
                ['off', 'Onay bekleyen'],
                ['on', 'Onaylı'],
              ] as [Filter['stamp'], string][]
            ).map(([v, l]) => (
              <MenuRadioItem key={v} value={v} onSelect={keepOpen(() => set({ stamp: v }))}>
                {l}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuLabel>Belge</MenuLabel>
          <MenuRadioGroup value={f.files}>
            {(
              [
                ['all', 'Belgeli ve belgesiz'],
                ['without', 'Belgesi eksik'],
                ['with', 'Belgesi olan'],
              ] as [Filter['files'], string][]
            ).map(([v, l]) => (
              <MenuRadioItem key={v} value={v} onSelect={keepOpen(() => set({ files: v }))}>
                {l}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuLabel>Para birimi</MenuLabel>
          <MenuRadioGroup value={f.currency}>
            {(['all', 'TRY', 'USD', 'EUR'] as Filter['currency'][]).map(v => (
              <MenuRadioItem key={v} value={v} onSelect={keepOpen(() => set({ currency: v }))}>
                {v === 'all' ? 'Her para birimi' : v === 'TRY' ? 'TL' : v}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
      {f.stamp !== 'all' && (
        <button type="button" className={cn(pill(true), 'pr-2')} onClick={() => set({ stamp: 'all' })} aria-label="Onay süzgecini kaldır">
          {f.stamp === 'off' ? 'Onay bekleyen' : 'Onaylı'}
          {x}
        </button>
      )}
      {f.files !== 'all' && (
        <button type="button" className={cn(pill(true), 'pr-2')} onClick={() => set({ files: 'all' })} aria-label="Belge süzgecini kaldır">
          {f.files === 'without' ? 'Belgesi eksik' : 'Belgeli'}
          {x}
        </button>
      )}
      {f.currency !== 'all' && (
        <button type="button" className={cn(pill(true), 'pr-2')} onClick={() => set({ currency: 'all' })} aria-label="Para birimi süzgecini kaldır">
          {f.currency === 'TRY' ? 'TL' : f.currency}
          {x}
        </button>
      )}
      {(f.period !== 'all' || f.account || f.status !== 'all' || f.kind !== 'all' || f.stamp !== 'all' || f.files !== 'all' || f.currency !== 'all') && (
        <button type="button" onClick={onClear} className="shrink-0 px-1.5 text-[12.5px] font-medium text-primary hover:underline">
          Temizle
        </button>
      )}
      {trailing && <div className="ml-auto hidden shrink-0 sm:block">{trailing}</div>}
    </div>
  );
}

/** Özet şeridi: dönem, kayıt sayısı, gelir, gider, net; sağda dikkat isteyenler (tıklanınca süzer). */
export function SummaryStrip({
  count,
  sum,
  label,
  attention,
  onAttention,
}: {
  count: number;
  sum: { income: number; expense: number; net: number };
  label: string;
  attention: { approve: number; docs: number };
  onAttention: (which: 'approve' | 'docs') => void;
}) {
  const Item = ({ k, v, tone }: { k: string; v: string; tone?: string }) => (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-[11.5px] text-muted-foreground">{k}</span>
      <b className={cn('text-[15px] font-semibold tabular-nums', tone)}>{v}</b>
    </span>
  );
  return (
    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-y border-foreground/[.06] bg-foreground/[.015] px-4 py-2.5 dark:bg-white/[.02]">
      <span className="text-[11.5px] text-muted-foreground">
        {label} · {count} kayıt
      </span>
      <Item k="Gelir" v={'+' + money(sum.income)} tone="text-success-fg" />
      <Item k="Gider" v={(sum.expense ? MINUS : '') + money(sum.expense)} />
      <Item k="Net" v={signedTry(sum.net)} />
      {attention.approve + attention.docs > 0 && (
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <i className="size-1.5 rounded-full bg-warning" aria-hidden />
          {attention.approve > 0 && (
            <button type="button" onClick={() => onAttention('approve')} className="hover:text-foreground hover:underline">
              {attention.approve} onay bekliyor
            </button>
          )}
          {attention.approve > 0 && attention.docs > 0 && <span aria-hidden>·</span>}
          {attention.docs > 0 && (
            <button type="button" onClick={() => onAttention('docs')} className="hover:text-foreground hover:underline">
              {attention.docs} belge eksik
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/* ---------- talimatlar sekmesi ---------- */
type Group = { key: 'pay' | 'approve' | 'docs'; title: string; hint: string; list: Entry[] };
/**
 * Onay kuyruğu: ödeme bekleyen → onay bekleyen → belgesi eksik. Her satırda sıradaki tek eylem
 * (başlık 4: önemli işlemde düğme onay animasyonu, Button onAction). Onay kaydı kilitler; yalnız sahip (can_stamp).
 */
export function InstructionsPanel({
  groups,
  canStamp,
  byCode,
  onOpen,
  onPaid,
  onStamp,
  onEdit,
}: {
  groups: { pay: Entry[]; approve: Entry[]; docs: Entry[] };
  canStamp: boolean;
  byCode: Map<string, Account>;
  onOpen: (e: Entry) => void;
  onPaid: (e: Entry) => Promise<unknown>;
  onStamp: (e: Entry) => Promise<unknown>;
  onEdit: (e: Entry) => void;
}) {
  const list: Group[] = [
    { key: 'pay', title: 'Ödeme ya da tahsilat bekleyen', hint: 'Talimat verildi; para henüz hesaptan çıkmadı ya da girmedi.', list: groups.pay },
    {
      key: 'approve',
      title: 'Onay bekleyen',
      hint: canStamp ? 'Ödendi; kontrol edip onayla. Onay kaydı kilitler.' : 'Ödendi; proje sahibinin onayını bekliyor.',
      list: groups.approve.filter(e => e.status === 'paid'),
    },
    { key: 'docs', title: 'Belgesi eksik', hint: 'Fatura ya da makbuz ekle; muhasebeci için gerekli.', list: groups.docs },
  ];
  if (!list.some(g => g.list.length))
    return (
      <div className="surface grid place-items-center gap-2 rounded-[12px] px-6 py-16 text-center">
        <SealCheck weight="fill" className="size-8 text-success" />
        <b className="text-[15px] font-semibold">Bekleyen talimat yok</b>
        <span className="text-[12.5px] text-muted-foreground">Bütün kayıtlar ödendi, belgelendi ve onaylandı.</span>
      </div>
    );
  return (
    <div className="grid gap-2.5">
      {list.map(
        g =>
          g.list.length > 0 && (
            <section key={g.key} aria-labelledby={`ins-${g.key}`} className="surface overflow-hidden rounded-[12px]">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-3">
                <h2 id={`ins-${g.key}`} className="text-[15px] font-semibold">
                  {g.title}
                </h2>
                <span className="text-[11.5px] font-semibold tabular-nums text-muted-foreground">{g.list.length}</span>
                <span className="w-full text-[12.5px] text-muted-foreground sm:ml-auto sm:w-auto">{g.hint}</span>
              </div>
              <ul>
                {g.list.map(e => (
                  <li key={e.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 border-t border-foreground/[.06] px-4 py-2.5">
                    {byCode.get(e.account_code) ? <AccountIcon icon={byCode.get(e.account_code)!.icon} type={byCode.get(e.account_code)!.type} /> : <span />}
                    <button
                      type="button"
                      onClick={() => onOpen(e)}
                      className="grid min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <b className="truncate text-[13.5px] font-semibold">{e.description}</b>
                      <span className="truncate text-[11.5px] text-muted-foreground">
                        {fmtShort.format(day(e.date))} · {byCode.get(e.pay_code)?.name || e.pay_code}
                        {e.party ? ` · ${e.party}` : ''}
                      </span>
                    </button>
                    <span className="flex items-center gap-3">
                      <b className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums">{signed(e)}</b>
                      {g.key === 'pay' && !e.stamped_at && (
                        <Button size="sm" variant="secondary" onAction={() => onPaid(e)} done={e.kind === 'income' ? 'Tahsil edildi' : 'Ödendi'}>
                          {e.kind === 'income' ? 'Tahsil edildi' : 'Ödendi işaretle'}
                        </Button>
                      )}
                      {g.key === 'approve' && canStamp && !e.files.length && (
                        // Onay kaydı kilitler ve kilitli kayda belge eklenemez: önce belge (impeccable denetimi, hata önleme)
                        <Button size="sm" variant="secondary" onClick={() => onEdit(e)} title="Onay kaydı kilitler; önce belgeyi ekle">
                          Önce belge ekle
                        </Button>
                      )}
                      {g.key === 'approve' && canStamp && e.files.length > 0 && (
                        <Button size="sm" variant="secondary" onAction={() => onStamp(e)} done="Onaylandı">
                          <SealCheck />
                          Onayla
                        </Button>
                      )}
                      {g.key === 'docs' && !e.stamped_at && (
                        <Button size="sm" variant="secondary" onClick={() => onEdit(e)}>
                          Belge ekle
                        </Button>
                      )}
                    </span>
                    <StepDots e={e} className="col-start-2 col-end-4" />
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}

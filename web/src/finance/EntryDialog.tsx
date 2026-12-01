import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowsClockwise, FilePdf, Image as ImageIcon, LockSimple, LockSimpleOpen, Paperclip, SealCheck, Trash, UploadSimple, X } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useMotionPrefs } from '@/lib/motion';
import { cn, todayIso } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Note, Segmented } from '@/components/ui/misc';
import { AccountIcon, ApprovalStamp, fileSize, stampTime } from './parts';
import { voucherPdf } from './pdf';
import { pdfToast } from '@/lib/pdf';
import { useApp } from '@/lib/app';
import {
  CURRENCIES,
  RATE_TYPE_NAMES,
  type RateInfo,
  choices,
  journal,
  KIND_NAMES,
  money,
  parseAmount,
  statusName,
  toTry,
  TYPE_NAMES,
  TYPE_ORDER,
  VAT_RATES,
  type Account,
  type Currency,
  type VatMode,
  type Entry,
  type FinData,
  type FinFile,
  type Kind,
  type Status,
} from './model';

type Draft = {
  kind: Kind;
  date: string;
  description: string;
  party: string;
  account_code: string;
  pay_code: string;
  amount: string;
  currency: Currency;
  rate: string;
  vat_rate: number;
  vat_mode: VatMode;
  status: Status;
  project: string;
  tags: string[];
};
/** Aynı gün ve para birimi için kur bir kez sorulur (pencere kapanıp açılsa da). */
const RATE_CACHE = new Map<string, Promise<RateInfo>>();
function lookupRate(cur: string, date: string, force = false) {
  const key = `${cur}|${date}`;
  let p = force ? undefined : RATE_CACHE.get(key);
  if (!p) {
    p = api<{ rate: RateInfo }>('fin_rate', { query: { cur, date } }).then(r => r.rate);
    RATE_CACHE.set(key, p);
    p.catch(() => RATE_CACHE.delete(key)); // hata saklanmaz, sonra yeniden denenir
  }
  return p;
}
export const clearRateCache = () => RATE_CACHE.clear();
const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
/** Türe göre ilk açılışta seçili gelen hesaplar: en sık kullanılanlar. */
const DEFAULT_ACCOUNT: Record<Kind, string> = { expense: '750.01', income: '601.02', transfer: '102.01' };
const DEFAULT_PAY: Record<Kind, string> = { expense: '102.01', income: '102.01', transfer: '136.01' };

function draftOf(e: Entry | null, kind: Kind, last?: Partial<Draft>, project = ''): Draft {
  if (e)
    return {
      kind: e.kind,
      date: e.date,
      description: e.description,
      party: e.party || '',
      account_code: e.account_code,
      pay_code: e.pay_code,
      amount: String(e.amount).replace('.', ','),
      currency: e.currency,
      rate: e.currency === 'TRY' ? '' : String(e.rate).replace('.', ','),
      vat_rate: e.vat_rate,
      vat_mode: e.vat_mode || 'included',
      status: e.status,
      project: e.project || '',
      tags: e.tags,
    };
  return {
    kind,
    date: todayIso(),
    description: '',
    party: '',
    account_code: DEFAULT_ACCOUNT[kind],
    pay_code: last?.pay_code || DEFAULT_PAY[kind],
    amount: '',
    currency: 'TRY',
    rate: '',
    vat_rate: 0,
    vat_mode: 'included',
    status: 'paid',
    project: last?.project || project,
    tags: [],
  };
}

/** Kayıt ekleme ve düzenleme. Onaylı kayıt yalnızca görüntülenir. */
export function EntryDialog({
  open,
  entry,
  kind,
  data,
  onClose,
  onSaved,
  onStamped,
}: {
  open: boolean;
  entry: Entry | null;
  kind: Kind;
  data: FinData;
  onClose: () => void;
  onSaved: (e: Entry) => void;
  onStamped?: (id: number) => void;
}) {
  const { me, canDelete } = useApp();
  const [d, setD] = useState<Draft>(() => draftOf(entry, kind, undefined, me.project?.name));
  const [files, setFiles] = useState<FinFile[]>([]);
  const [queue, setQueue] = useState<File[]>([]);
  const [err, setErr] = useState('');
  /** Diğer düğmeleri kilitler; 'done' = onay görünürken pencere kapanmayı bekliyor */
  const [busy, setBusy] = useState<'' | 'save' | 'stamp' | 'unstamp' | 'done'>('');
  const { evo } = useMotionPrefs();
  const [rateBusy, setRateBusy] = useState(false);
  const [rateNote, setRateNote] = useState('');
  const [rateSource, setRateSource] = useState<'tcmb' | 'manual' | 'saved' | ''>('');
  const [mode, setMode] = useState<'rate' | 'bank'>('rate');
  const [bankTry, setBankTry] = useState('');
  const autoKey = useRef('');
  const [tag, setTag] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const locked = !!entry?.stamped_at;
  const accounts = data.accounts;
  const byCode = useMemo(() => new Map(accounts.map(a => [a.code, a])), [accounts]);

  useEffect(() => {
    if (!open) return;
    const last = data.entries[0];
    setD(
      draftOf(
        entry,
        kind,
        last ? { pay_code: last.kind === kind ? last.pay_code : undefined, project: last.project || undefined } : undefined,
        me.project?.name,
      ),
    );
    setFiles(entry?.files || []);
    setQueue([]);
    setErr('');
    setRateNote('');
    setTag('');
    setMode(entry?.paid_try != null ? 'bank' : 'rate');
    setBankTry(entry?.paid_try != null ? String(entry.paid_try).replace('.', ',') : '');
    setRateSource(entry && entry.currency !== 'TRY' ? 'saved' : '');
    autoKey.current = entry ? `${entry.currency}|${entry.date}` : '';
    if (entry && entry.currency !== 'TRY') setRateNote('Kayıttaki kur');
  }, [open, entry, kind]); // eslint-disable-line

  const set = (p: Partial<Draft>) => setD(o => ({ ...o, ...p }));
  const setKind = (k: Kind) =>
    set({
      kind: k,
      account_code: choices(accounts, k, 'account').some(a => a.code === d.account_code) ? d.account_code : DEFAULT_ACCOUNT[k],
      pay_code: choices(accounts, k, 'pay').some(a => a.code === d.pay_code) ? d.pay_code : DEFAULT_PAY[k],
      vat_rate: k === 'transfer' ? 0 : d.vat_rate,
      vat_mode: k === 'expense' ? d.vat_mode : 'included',
    });

  const amount = parseAmount(d.amount);
  const bank = d.currency !== 'TRY' && mode === 'bank' ? parseAmount(bankTry) : NaN;
  const typedRate = d.currency === 'TRY' ? 1 : parseAmount(d.rate);
  // Banka modunda kur yoksa kur TL tutarından çıkarılır (kur farkı yazılamaz); kur varsa kayıt kurla, fark 646/656'ya
  const rateKnown = typedRate > 0;
  const rate = rateKnown ? typedRate : mode === 'bank' && bank > 0 && amount > 0 ? bank / amount : NaN;
  const tryAmount = Number.isFinite(amount) && amount > 0 && rate > 0 ? (rateKnown ? toTry(amount, rate) : Math.round(bank * 100) / 100) : NaN;
  const paidTry = mode === 'bank' && rateKnown && bank > 0 ? Math.round(bank * 100) / 100 : null;
  const lines = Number.isFinite(tryAmount)
    ? journal(
        d.kind,
        d.status,
        d.account_code,
        d.pay_code,
        tryAmount,
        d.vat_rate,
        d.kind === 'expense' ? d.vat_mode : 'included',
        d.kind === 'transfer' ? null : paidTry,
      )
    : [];
  const parties = useMemo(() => [...new Set(data.entries.map(e => e.party).filter(Boolean) as string[])].slice(0, 50), [data.entries]);
  const projects = useMemo(
    () => [...new Set([me.project?.name || '', ...(data.entries.map(e => e.project).filter(Boolean) as string[])].filter(Boolean))],
    [data.entries, me.project?.name],
  );
  const allTags = useMemo(() => [...new Set(data.entries.flatMap(e => e.tags))].filter(t => !d.tags.includes(t)).slice(0, 12), [data.entries, d.tags]);

  /** Aynı karşı tarafa daha önce kayıt girildiyse hesabı ve etiketleri oradan öner (ör. OpenAI → 750.01). */
  const pickParty = (party: string) => {
    const prev = data.entries.find(e => e.party === party && e.kind === d.kind);
    set(
      prev && !entry
        ? {
            party,
            account_code: prev.account_code,
            pay_code: prev.pay_code,
            currency: prev.currency,
            vat_rate: prev.vat_rate,
            tags: d.tags.length ? d.tags : prev.tags,
          }
        : { party },
    );
  };

  /** TCMB kuru: önbellekte varsa beklemeden gelir. Elle yazılmış kurun üstüne yalnızca "Kuru getir"e basınca yazılır. */
  const fetchRate = async (cur = d.currency, date = d.date, force = false) => {
    if (cur === 'TRY' || !date) return;
    setRateBusy(true);
    try {
      const r = await lookupRate(cur, date, force);
      setD(o => (o.currency !== cur || o.date !== date ? o : { ...o, rate: String(r.rate).replace('.', ',') }));
      setRateSource('tcmb');
      setRateNote(
        `TCMB ${fmtDay(r.date)} bülteni, ${RATE_TYPE_NAMES[r.type]} kuru${r.date !== date ? (r.day === 'prev' ? ' (bir önceki iş günü)' : ' (o gün bülten yok; önceki iş günü)') : ''}`,
      );
    } catch (e) {
      setRateNote(errText(e) || 'Kur alınamadı. Elle yazabilirsin.');
    } finally {
      setRateBusy(false);
    }
  };
  // Para birimi ya da tarih değişince kur kendiliğinden gelir (elle yazılmışsa dokunulmaz)
  useEffect(() => {
    if (!open || d.currency === 'TRY') return;
    const key = `${d.currency}|${d.date}`;
    if (key === autoKey.current) return;
    autoKey.current = key;
    if (rateSource === 'manual') {
      setRateNote('Elle yazılan kur korunuyor. TCMB kuru için "Kuru getir"e bas.');
      return;
    }
    const t = setTimeout(() => fetchRate(d.currency, d.date), 250);
    return () => clearTimeout(t);
  }, [open, d.currency, d.date]); // eslint-disable-line
  const bankDiff = paidTry != null && Number.isFinite(tryAmount) ? Math.round((paidTry - tryAmount) * 100) / 100 : null;

  const addTag = (t: string) => {
    const v = t.trim().slice(0, 32);
    if (v && !d.tags.includes(v)) set({ tags: [...d.tags, v] });
    setTag('');
  };

  const upload = async (entryId: number, list: File[]) => {
    const out: FinFile[] = [];
    for (const f of list) {
      const body = new FormData();
      body.append('entry', String(entryId));
      body.append('file', f);
      try {
        out.push((await api<{ file: FinFile }>('fin_file_upload', { body })).file);
      } catch (e) {
        toast.error(`${f.name}: ${errText(e)}`);
      }
    }
    return out;
  };
  const pickFiles = async (list: FileList | null) => {
    const arr = [...(list || [])];
    if (!arr.length) return;
    if (entry) {
      const up = await upload(entry.id, arr);
      if (up.length) {
        setFiles(f => [...f, ...up]);
        toast.success(up.length > 1 ? `${up.length} belge eklendi.` : 'Belge eklendi.');
      }
    } else setQueue(q => [...q, ...arr]);
  };
  const removeFile = async (f: FinFile) => {
    try {
      await api('fin_file_delete', { json: { id: f.id } });
      setFiles(x => x.filter(y => y.id !== f.id));
      toast.success('Belge kaldırıldı.');
    } catch (e) {
      toast.error(errText(e));
    }
  };

  /** Formu kaydeder; hata varsa null döner ve pencerede gösterir. */
  const persist = async (): Promise<Entry | null> => {
    setErr('');
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('Tutarı yaz (ör. 20 ya da 1.250,50).');
      return null;
    }
    if (d.currency !== 'TRY' && mode === 'bank' && !(bank > 0)) {
      setErr('Ekstredeki TL tutarını yaz.');
      return null;
    }
    if (d.currency !== 'TRY' && !(rate > 0)) {
      setErr(`Kuru yaz ya da "Kuru getir"e bas (1 ${d.currency} kaç TL?).`);
      return null;
    }
    if (d.kind === 'expense' && d.vat_mode === 'reverse' && !d.vat_rate) {
      setErr('Sorumlu sıfatıyla KDV için oranı seç (genellikle %20).');
      return null;
    }
    try {
      const r = await api<{ entry: Entry }>('fin_entry_save', {
        json: {
          ...d,
          id: entry?.id || 0,
          amount,
          rate: d.currency === 'TRY' ? 1 : rateKnown ? typedRate : '',
          vat_mode: d.kind === 'expense' ? d.vat_mode : 'included',
          ...(mode === 'bank' && d.currency !== 'TRY' ? { paid_try: bank } : {}),
        },
      });
      let saved = r.entry;
      if (queue.length) {
        const up = await upload(saved.id, queue);
        saved = { ...saved, files: [...saved.files, ...up] };
        setQueue([]);
      }
      return saved;
    } catch (e) {
      setErr(errText(e));
      return null;
    }
  };
  /**
   * Önemli işlemler (Kaydet, Onayla, Onayı kaldır) düğmenin onAction'ı ile yürür: hata pencerede yazılır ve düğme sarsılır.
   * Yeni tasarımda onay düğmede görünür, pencere ardından kapanır; eski tasarımda bildirim balonu ve hemen kapanma.
   */
  const failed = () => new Error('Kaydedilemedi');
  const shown = () => {}; // hata zaten pencerede yazılı (Note)
  const finish = (fn: () => void) => {
    if (!evo) return fn();
    setBusy('done');
    setTimeout(() => {
      setBusy('');
      fn();
    }, 900);
  };
  const submit = async () => {
    setBusy('save');
    const saved = await persist();
    setBusy('');
    if (!saved) throw failed();
    if (!evo) toast.success(entry ? 'Kayıt güncellendi.' : `${KIND_NAMES[d.kind]} kaydedildi.`);
    finish(() => {
      onSaved(saved);
      onClose();
    });
  };
  /** Onay damgası: penceredeki son hali kaydeder, sonra onaylar ve kilitler. */
  const approve = async () => {
    if (!entry) return false;
    setBusy('stamp');
    try {
      const saved = await persist();
      if (!saved) throw failed();
      try {
        await api('fin_stamp', { json: { id: saved.id, on: true } });
      } catch (e) {
        setErr(errText(e));
        throw e;
      }
      if (!evo) toast.success(`#${saved.id} onaylandı ve kilitlendi · ${stampTime(new Date().toISOString().slice(0, 19).replace('T', ' '))}`);
      finish(() => {
        onStamped?.(saved.id);
        onSaved(saved);
        onClose();
      });
    } finally {
      setBusy(b => (b === 'stamp' ? '' : b));
    }
  };
  const unstamp = async () => {
    if (!entry) return false;
    setBusy('unstamp');
    try {
      await api('fin_stamp', { json: { id: entry.id, on: false } });
    } catch (e) {
      setErr(errText(e));
      throw e;
    } finally {
      setBusy('');
    }
    if (!evo) toast.success(`#${entry.id} onayı kaldırıldı; kayıt yeniden düzenlenebilir.`);
    finish(() => {
      onSaved(entry);
      onClose();
    });
  };

  const accountChoices = choices(accounts, d.kind, 'account', entry?.account_code);
  const payChoices = choices(accounts, d.kind, 'pay', entry?.pay_code);
  const title = entry ? `${KIND_NAMES[entry.kind]} kaydı #${entry.id}` : `Yeni ${KIND_NAMES[d.kind].toLocaleLowerCase('tr')}`;

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent
        title={title}
        description={locked ? undefined : 'Sen kaydı gir; yevmiye satırlarını panel kendisi oluşturur.'}
        className="sm:max-w-[520px]"
      >
        {locked && entry && (
          <div className="mb-4 flex items-center gap-3 rounded-[10px] bg-success/[.07] p-3.5">
            <ApprovalStamp e={entry} users={data.users} />
            <p className="grid gap-0.5 text-[12.5px] leading-snug text-muted-foreground">
              <span>
                <b className="font-semibold text-foreground">{data.users[String(entry.stamped_by)] || 'Yönetici'}</b> onayladı ·{' '}
                <b className="font-semibold tabular-nums text-foreground">{stampTime(entry.stamped_at)}</b>
              </span>
              <span>
                Bu kayıt onaylı ve kilitli. {data.can_stamp ? 'Değiştirmek için önce onayı kaldır.' : 'Değiştirmek için bir yönetici önce onayı kaldırmalı.'}
              </span>
            </p>
          </div>
        )}
        <form onSubmit={e => e.preventDefault()} className="grid gap-4 pb-1">
          <fieldset disabled={locked} className="grid min-w-0 gap-4">
            {!entry && (
              <Segmented
                value={d.kind}
                onChange={setKind}
                options={[
                  ['expense', 'Gider'],
                  ['income', 'Gelir'],
                  ['transfer', 'Aktarım'],
                ]}
              />
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
              <Field label="Açıklama">
                <Input
                  autoFocus={!entry}
                  value={d.description}
                  maxLength={300}
                  onChange={e => set({ description: e.target.value })}
                  placeholder={
                    d.kind === 'expense' ? 'ChatGPT Plus aboneliği' : d.kind === 'income' ? 'Elmas paketi satışları' : 'Mağaza ödemesi bankaya geçti'
                  }
                />
              </Field>
              <Field label="Tarih">
                <DatePicker value={d.date} clearable={false} aria-label="Tarih" onChange={v => set({ date: v })} />
              </Field>
            </div>

            {d.kind !== 'transfer' && (
              <Field label={d.kind === 'expense' ? 'Kime ödendi?' : 'Kimden geldi?'}>
                <Input
                  list="fin-parties"
                  value={d.party}
                  maxLength={120}
                  onChange={e => set({ party: e.target.value })}
                  onBlur={e => e.target.value && pickParty(e.target.value)}
                  placeholder={d.kind === 'expense' ? 'OpenAI, Hostinger, Unity…' : 'Google Play, App Store, Steam…'}
                />
                <datalist id="fin-parties">
                  {parties.map(p => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </Field>
            )}

            <AccountSelect
              label={d.kind === 'expense' ? 'Gider hesabı' : d.kind === 'income' ? 'Gelir hesabı' : 'Paranın gittiği hesap'}
              value={d.account_code}
              list={accountChoices}
              byCode={byCode}
              onChange={v => set({ account_code: v })}
            />
            <AccountSelect
              label={d.kind === 'expense' ? 'Nereden ödendi?' : d.kind === 'income' ? 'Nereye geldi?' : 'Paranın çıktığı hesap'}
              value={d.pay_code}
              list={payChoices}
              byCode={byCode}
              onChange={v => set({ pay_code: v })}
            />

            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <Field
                label="Tutar"
                hint={
                  d.vat_rate ? (d.vat_mode === 'reverse' && d.kind === 'expense' ? 'Faturadaki tutar (KDV üstüne eklenir)' : 'KDV dahil toplam') : undefined
                }
              >
                <Input
                  inputMode="decimal"
                  value={d.amount}
                  onChange={e => set({ amount: e.target.value })}
                  placeholder="0,00"
                  className="text-[17px] font-semibold tabular-nums"
                />
              </Field>
              <Field label="Para birimi">
                <Segmented
                  value={d.currency}
                  onChange={c => {
                    set({ currency: c, rate: '' });
                    setRateNote('');
                    if (rateSource !== 'manual') setRateSource('');
                  }}
                  options={CURRENCIES.map(c => [c, c === 'TRY' ? 'TL' : c] as [Currency, string])}
                />
              </Field>
            </div>

            {d.currency !== 'TRY' && (
              <div className="grid gap-2.5 rounded-[10px] bg-foreground/[.035] p-3.5 dark:bg-white/[.05]">
                <Segmented
                  value={mode}
                  onChange={m => {
                    setMode(m);
                    if (m === 'bank' && !bankTry && Number.isFinite(tryAmount)) setBankTry(String(tryAmount).replace('.', ','));
                  }}
                  options={[
                    ['rate', 'TCMB kuruyla çevir'],
                    ['bank', 'Bankanın çektiği TL'],
                  ]}
                />
                <div className="flex items-end gap-2">
                  <Field label={`TCMB kuru (1 ${d.currency} = ? TL)`} className="flex-1">
                    <Input
                      inputMode="decimal"
                      value={d.rate}
                      onChange={e => {
                        set({ rate: e.target.value });
                        setRateSource('manual');
                        setRateNote('Elle yazıldı');
                      }}
                      placeholder="34,2500"
                      className="tabular-nums"
                    />
                  </Field>
                  <Button variant="secondary" busy={rateBusy} onClick={() => fetchRate(d.currency, d.date, true)}>
                    <ArrowsClockwise />
                    Kuru getir
                  </Button>
                </div>
                {mode === 'bank' && (
                  <Field label={d.kind === 'income' ? 'Bankaya giren TL tutarı' : 'Hesap ekstresindeki TL tutarı'}>
                    <Input inputMode="decimal" value={bankTry} onChange={e => setBankTry(e.target.value)} placeholder="692,40" className="tabular-nums" />
                  </Field>
                )}
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {Number.isFinite(tryAmount) ? (
                    <>
                      Kayıt tutarı <b className="tabular-nums text-foreground">{money(tryAmount)}</b>.{' '}
                    </>
                  ) : null}
                  {mode === 'rate' ? (
                    rateNote
                  ) : bankDiff !== null && bankDiff !== 0 ? (
                    <>
                      Bankadan {d.kind === 'income' ? 'giren' : 'çıkan'} {money(paidTry!)}; fark{' '}
                      <b className={cn('tabular-nums', (d.kind === 'income' ? -bankDiff : bankDiff) > 0 ? 'text-destructive' : 'text-success')}>
                        {bankDiff > 0 ? '+' : ''}
                        {money(bankDiff)}
                      </b>{' '}
                      kambiyo {(d.kind === 'income' ? -bankDiff : bankDiff) > 0 ? 'zararı (656)' : 'kârı (646)'} olarak yazılır.
                    </>
                  ) : !rateKnown ? (
                    'TCMB kuru yoksa kur, yazdığın TL tutarından hesaplanır (kur farkı ayrılmaz).'
                  ) : (
                    'Kart ya da banka dövizi kendi kuruyla çevirdiyse ekstredeki TL tutarını yaz; kayıt TCMB kuruyla tutulur, fark kambiyo hesabına gider.'
                  )}
                </p>
              </div>
            )}

            {d.kind !== 'transfer' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="KDV oranı">
                  <Segmented value={d.vat_rate} onChange={v => set({ vat_rate: v })} options={VAT_RATES.map(v => [v, `%${v}`] as [number, string])} />
                </Field>
                <Field label="Durum">
                  <Segmented
                    value={d.status}
                    onChange={v => set({ status: v })}
                    options={[
                      ['paid', statusName('paid', d.kind)],
                      ['pending', 'Bekliyor'],
                    ]}
                  />
                </Field>
              </div>
            )}
            {d.kind === 'expense' && (
              <Field
                label="KDV türü"
                hint={
                  d.vat_mode === 'reverse'
                    ? 'KDV faturada yoktur; tutarın üstüne hesaplanır, 2 No.lu KDV beyannamesiyle ödenir ve indirilir (191 / 360).'
                    : d.currency !== 'TRY'
                      ? 'Yurt dışı firmadan hizmet (ChatGPT, Midjourney, Unity…) aldıysan genellikle "Sorumlu KDV" seçilir. Muhasebecine danış.'
                      : undefined
                }
              >
                <Segmented
                  value={d.vat_mode}
                  onChange={v => set({ vat_mode: v, vat_rate: v === 'reverse' && !d.vat_rate ? 20 : d.vat_rate })}
                  options={[
                    ['included', 'Fiyata dahil'],
                    ['reverse', 'Sorumlu KDV (yurt dışı hizmet)'],
                  ]}
                />
              </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Proje">
                <Input
                  list="fin-projects"
                  value={d.project}
                  maxLength={80}
                  onChange={e => set({ project: e.target.value })}
                  placeholder={me.project?.name || 'Proje adı'}
                />
                <datalist id="fin-projects">
                  {projects.map(p => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </Field>
              <Field label="Etiketler">
                <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-[12px] bg-foreground/[.05] px-2 py-1 dark:bg-white/[.07]">
                  {d.tags.map(t => (
                    <span key={t} className="inline-flex h-6 items-center gap-1 rounded-full bg-primary/[.12] pl-2 pr-1 text-[12px] font-medium text-primary">
                      {t}
                      <button
                        type="button"
                        aria-label={`${t} etiketini kaldır`}
                        className="grid size-4 place-items-center rounded-full hover:bg-primary/20"
                        onClick={() => set({ tags: d.tags.filter(x => x !== t) })}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    value={tag}
                    onChange={e => setTag(e.target.value)}
                    aria-label="Etiket ekle"
                    placeholder={d.tags.length ? '' : 'abonelik, reklam…'}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTag(tag);
                      } else if (e.key === 'Backspace' && !tag && d.tags.length) set({ tags: d.tags.slice(0, -1) });
                    }}
                    onBlur={() => tag && addTag(tag)}
                    className="h-7 min-w-[80px] flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
                  />
                </div>
              </Field>
            </div>
            {allTags.length > 0 && !locked && (
              <div className="-mt-2 flex flex-wrap gap-1.5">
                {allTags.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => addTag(t)}
                    className="h-6 rounded-full bg-foreground/[.05] px-2 text-[11.5px] text-muted-foreground hover:bg-foreground/[.09] hover:text-foreground dark:bg-white/[.06]"
                  >
                    + {t}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          {/* Belgeler: fiş, fatura, dekont */}
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">Fiş ve faturalar</span>
              {!locked && (
                <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>
                  <UploadSimple />
                  Belge ekle
                </Button>
              )}
            </div>
            {files.length + queue.length === 0 ? (
              <p className="text-xs text-muted-foreground">{locked ? 'Belge yok.' : 'PDF, JPG, PNG ya da WEBP; en fazla 12 MB.'}</p>
            ) : (
              <ul className="grid gap-1.5">
                {files.map(f => (
                  <FileRow
                    key={f.id}
                    name={f.name}
                    mime={f.mime}
                    size={f.size}
                    href={`api.php?action=fin_file&id=${f.id}`}
                    onRemove={locked || !canDelete ? undefined : () => removeFile(f)}
                  />
                ))}
                {queue.map((f, i) => (
                  <FileRow key={'q' + i} name={f.name} mime={f.type} size={f.size} pending onRemove={() => setQueue(q => q.filter((_, j) => j !== i))} />
                ))}
              </ul>
            )}
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={e => {
                pickFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {/* Yevmiye önizlemesi */}
          {lines.length > 0 && (
            <div className="grid gap-1.5">
              <span className="text-[13px] font-semibold">Yevmiye kaydı</span>
              <table className="w-full text-[12.5px] tabular-nums">
                <thead>
                  <tr className="text-[11.5px] text-muted-foreground">
                    <th className="py-1 text-left font-medium">Hesap</th>
                    <th className="py-1 text-right font-medium">Borç</th>
                    <th className="py-1 text-right font-medium">Alacak</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => {
                    const a = byCode.get(l.code);
                    return (
                      <tr key={i} className="border-t border-foreground/[.06]">
                        <td className={cn('py-1.5', l.credit && 'pl-5')}>
                          {a && <AccountIcon icon={a.icon} type={a.type} size="sm" className="mr-2 inline-grid align-middle" />}
                          <span className="font-medium">{l.code}</span> <span className="text-muted-foreground">{a?.name}</span>
                        </td>
                        <td className="py-1.5 text-right">{l.debit ? money(l.debit) : ''}</td>
                        <td className="py-1.5 text-right">{l.credit ? money(l.credit) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {d.status === 'pending' && d.kind !== 'transfer' && (
                <p className="text-xs text-muted-foreground">
                  Bekleyen kayıt {d.kind === 'expense' ? '320 Satıcılar' : '120 Alıcılar'} hesabına yazılır; "{statusName('paid', d.kind)}" yapınca seçtiğin
                  hesaba geçer.
                </p>
              )}
            </div>
          )}

          {entry && (
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              Ekleyen: {data.users[String(entry.created_by)] || '—'} · {stampTime(entry.created_at)}
              {entry.updated_at && entry.updated_at !== entry.created_at ? (
                <>
                  {' '}
                  · Son değişiklik: {data.users[String(entry.updated_by)] || '—'} · {stampTime(entry.updated_at)}
                </>
              ) : null}
            </p>
          )}

          {err && <Note tone="danger">{err}</Note>}
          {entry && !locked && !data.can_stamp && <p className="text-xs text-muted-foreground">Onay bekliyor: bir yönetici bu kaydı açıp onaylayabilir.</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {entry && (
              <Button
                variant="ghost"
                className="mr-auto"
                onClick={() => pdfToast(() => voucherPdf(entry, data, me.user))}
                title="Muhasebe fişini PDF olarak indir"
              >
                <FilePdf />
                Fiş PDF
              </Button>
            )}
            <Button variant="outline" onClick={onClose}>
              {locked ? 'Kapat' : 'Vazgeç'}
            </Button>
            {!locked && (
              <Button
                type="submit"
                variant={entry && data.can_stamp ? 'secondary' : 'default'}
                onAction={submit}
                done={entry ? 'Kaydedildi' : 'Eklendi'}
                onFail={shown}
                disabled={!!busy && busy !== 'save'}
              >
                {entry ? 'Kaydet' : `${KIND_NAMES[d.kind]} ekle`}
              </Button>
            )}
            {entry && !locked && data.can_stamp && (
              <Button
                className="text-white [--tint:var(--success)]"
                onAction={approve}
                done="Onaylandı"
                onFail={shown}
                disabled={!!busy && busy !== 'stamp'}
                title="Kaydedip onay damgası vurur; kayıt kilitlenir"
              >
                <SealCheck weight="fill" />
                Onayla ve kilitle
              </Button>
            )}
            {locked && data.can_stamp && (
              <Button variant="secondary" onAction={unstamp} done="Kaldırıldı" onFail={shown} disabled={!!busy && busy !== 'unstamp'}>
                <LockSimpleOpen />
                Onayı kaldır
              </Button>
            )}
            {locked && !data.can_stamp && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <LockSimple />
                Kilitli
              </span>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccountSelect({
  label,
  value,
  list,
  byCode,
  onChange,
}: {
  label: string;
  value: string;
  list: Account[];
  byCode: Map<string, Account>;
  onChange: (v: string) => void;
}) {
  const cur = byCode.get(value);
  const groups = TYPE_ORDER.map(t => [t, list.filter(a => a.type === t)] as const).filter(([, l]) => l.length);
  return (
    <Field label={label}>
      <div className="relative">
        {cur && <AccountIcon icon={cur.icon} type={cur.type} size="sm" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2" />}
        <NativeSelect value={list.some(a => a.code === value) ? value : ''} onChange={e => onChange(e.target.value)} className={cn(cur && 'pl-10')}>
          {!list.some(a => a.code === value) && <option value="">Hesap seç</option>}
          {groups.map(([t, l]) => (
            <optgroup key={t} label={TYPE_NAMES[t]}>
              {l.map(a => (
                <option key={a.code} value={a.code}>
                  {a.code} · {a.name}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </div>
      {cur?.note && <p className="text-xs text-muted-foreground">{cur.note}</p>}
    </Field>
  );
}

function FileRow({
  name,
  mime,
  size,
  href,
  pending,
  onRemove,
}: {
  name: string;
  mime: string;
  size: number;
  href?: string;
  pending?: boolean;
  onRemove?: () => void;
}) {
  const I = mime === 'application/pdf' ? FilePdf : mime.startsWith('image/') ? ImageIcon : Paperclip;
  return (
    <li className="flex items-center gap-2.5 rounded-[12px] bg-foreground/[.035] px-3 py-2 dark:bg-white/[.05]">
      <I weight="fill" className={cn('size-5 shrink-0', mime === 'application/pdf' ? 'text-destructive' : 'text-info')} />
      {href ? (
        <a href={href} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-[13px] font-medium hover:underline">
          {name}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{name}</span>
      )}
      <span className="shrink-0 text-[11.5px] text-muted-foreground">{pending ? 'kaydedince yüklenir' : fileSize(size)}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={`${name} belgesini kaldır`}
          onClick={onRemove}
          className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash className="size-4" />
        </button>
      )}
    </li>
  );
}

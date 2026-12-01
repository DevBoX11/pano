import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ArrowsClockwise, Bank, GearSix } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menu';
import { Segmented } from '@/components/ui/misc';
import { clearRateCache } from './EntryDialog';
import { RATE_DAY_NAMES, RATE_TYPE_NAMES, rateText, type RateSettings } from './model';

type Latest = { date: string; rates: Record<string, { date: string; bulletin: string | null; buying: number; selling: number }> } & RateSettings;
const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));

/** Sayfanın üstünde son TCMB bülteni: USD ve EUR alış/satış. Yönetici hangi kurun kullanılacağını buradan seçer. */
export function RateStrip({
  settings,
  canEdit,
  onSettings,
  cell,
}: {
  settings: RateSettings;
  canEdit: boolean;
  onSettings: (s: RateSettings) => void;
  /** Özet şeridinin içinde tek hücre olarak (masaüstü) */
  cell?: boolean;
}) {
  const [latest, setLatest] = useState<Latest | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await api<{ latest: Latest | null }>('fin_rates');
      setLatest(r.latest);
      setState(r.latest ? 'ok' : 'error');
    } catch {
      setState('error');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const used = (latest?.type || settings.type) === 'selling' ? 'selling' : 'buying';
  const refresh = () => {
    clearRateCache();
    load();
  };
  const saved = (s: RateSettings) => {
    clearRateCache();
    onSettings(s);
    load();
  };
  if (cell)
    return (
      <div className="flex min-w-0 flex-[1.6] items-center gap-2 px-3.5 py-1.5" aria-live="polite">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <span
            className="truncate text-[11.5px] text-muted-foreground"
            title={`Kayıtlarda ${RATE_TYPE_NAMES[settings.type]}, ${RATE_DAY_NAMES[settings.day]}`}
          >
            TCMB {used === 'selling' ? 'satış' : 'alış'} kuru{latest ? ` · ${fmtDay(latest.date)}` : ''}
          </span>
          <span className="flex min-w-0 items-baseline gap-3 truncate text-[13px] tabular-nums">
            {state === 'loading' && !latest && <span className="text-muted-foreground">Soruluyor…</span>}
            {state === 'error' && !latest && <span className="text-muted-foreground">Ulaşılamıyor; kuru elle yaz</span>}
            {latest &&
              Object.entries(latest.rates).map(([cur, r]) => (
                <span key={cur} className="flex items-baseline gap-1" title={`${cur} döviz alış ${rateText(r.buying)} · döviz satış ${rateText(r.selling)}`}>
                  <b className="font-semibold">{cur}</b>
                  <span>{rateText(used === 'selling' ? r.selling : r.buying)}</span>
                </span>
              ))}
          </span>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Kurları yenile" busy={state === 'loading'} onClick={refresh}>
          <ArrowsClockwise />
        </Button>
        {canEdit && <Settings settings={settings} onSaved={saved} />}
      </div>
    );
  return (
    <div className="ui-card flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-5" aria-live="polite">
      <span className="flex items-center gap-2 text-[13px] font-semibold">
        <span className="grid size-7 place-items-center rounded-[8px] bg-teal/[.13] text-teal">
          <Bank weight="fill" className="size-4" />
        </span>
        TCMB kuru
        {latest && <span className="font-normal text-muted-foreground">{fmtDay(latest.date)} bülteni</span>}
      </span>
      {state === 'loading' && !latest && <span className="text-[13px] text-muted-foreground">Merkez Bankası'na soruluyor…</span>}
      {state === 'error' && !latest && <span className="text-[13px] text-muted-foreground">Şu an TCMB'ye ulaşılamıyor; kayıtta kuru elle yazabilirsin.</span>}
      {latest &&
        Object.entries(latest.rates).map(([cur, r]) => (
          <span key={cur} className="flex items-baseline gap-2 text-[13px] tabular-nums">
            <b className="font-semibold">{cur}</b>
            <span className={cn(used === 'buying' ? 'font-semibold text-foreground' : 'text-muted-foreground')} title="Döviz alış">
              {rateText(r.buying)}
            </span>
            <span className="text-muted-foreground/60">/</span>
            <span className={cn(used === 'selling' ? 'font-semibold text-foreground' : 'text-muted-foreground')} title="Döviz satış">
              {rateText(r.selling)}
            </span>
          </span>
        ))}
      <span className="ml-auto flex items-center gap-1">
        <span className="hidden text-[12.5px] text-muted-foreground md:inline">
          Kayıtlarda {RATE_TYPE_NAMES[settings.type]}, {RATE_DAY_NAMES[settings.day]}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Kurları yenile" busy={state === 'loading'} onClick={refresh}>
          <ArrowsClockwise />
        </Button>
        {canEdit && <Settings settings={settings} onSaved={saved} />}
      </span>
    </div>
  );
}

function Settings({ settings, onSaved }: { settings: RateSettings; onSaved: (s: RateSettings) => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(settings);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setV(settings);
  }, [open, settings]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ settings: RateSettings }>('fin_rate_settings', { json: v });
      toast.success('Kur ayarı kaydedildi. Yeni kayıtlarda geçerli.');
      onSaved(r.settings);
      setOpen(false);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Kur ayarı">
          <GearSix />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] p-4">
        <div className="grid gap-4">
          <div className="grid gap-1">
            <b className="text-[15px] font-semibold">Kayıtlarda hangi kur?</b>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Yaygın uygulama, işlem günündeki TCMB döviz alış kurudur. Muhasebecin farklı kullanıyorsa buradan değiştir. Var olan kayıtlar değişmez.
            </p>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-semibold">Kur türü</span>
            <Segmented
              value={v.type}
              onChange={type => setV({ ...v, type })}
              options={[
                ['buying', 'Döviz alış'],
                ['selling', 'Döviz satış'],
              ]}
            />
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-semibold">Hangi günün bülteni?</span>
            <Segmented
              value={v.day}
              onChange={day => setV({ ...v, day })}
              options={[
                ['same', 'İşlem günü'],
                ['prev', 'Bir önceki iş günü'],
              ]}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              TCMB bülteni her iş günü 15.30'da yayımlanır. Hafta sonu ve tatillerde önceki iş gününün kuru kullanılır.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button busy={busy} onClick={save}>
              Kaydet
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

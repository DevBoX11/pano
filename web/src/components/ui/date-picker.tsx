import { useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { tr } from 'react-day-picker/locale';
import { CalendarBlank, X } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { FIELD } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './menu';

/** "2026-11-14" ↔ Date (yerel gün; saat dilimi kaymasın diye öğlen) */
const toDate = (v: string) => {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : undefined;
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Her cihazda aynı görünen Türkçe tarih seçici (react-day-picker). Değer "YYYY-AA-GG" metnidir; boş = tarih yok.
 * Tarayıcının kendi tarih kutusunun yerine geçer.
 */
export function DatePicker({
  value,
  onChange,
  disabled,
  clearable = true,
  placeholder = 'Tarih seç',
  className,
  compact,
  danger,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  className?: string;
  /** Tablo ve süzgeçler için kısa yazım ve küçük boy */
  compact?: boolean;
  /** Geciken tarih gibi uyarı rengi */
  danger?: boolean;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const d = toDate(value);
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={ariaLabel ? `${ariaLabel}: ${d ? fmt.format(d) : 'seçilmedi'}` : undefined}
          className={cn(
            FIELD,
            'inline-flex items-center gap-2 text-left tabular-nums outline-none disabled:cursor-not-allowed',
            compact ? 'h-8 px-2.5 text-[13px]' : 'h-10',
            !d && 'text-muted-foreground',
            danger && d && 'text-destructive',
            className,
          )}
        >
          <CalendarBlank className="size-4 shrink-0 opacity-70" aria-hidden />
          <span className="truncate">{d ? (compact ? fmtShort : fmt).format(d) : placeholder}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <DayPicker
          mode="single"
          locale={tr}
          weekStartsOn={1}
          selected={d}
          defaultMonth={d}
          onSelect={x => x && pick(toIso(x))}
          captionLayout="dropdown"
          startMonth={new Date(2020, 0)}
          endMonth={new Date(new Date().getFullYear() + 5, 11)}
          className="mgb-rdp"
        />
        <div className="mt-1 flex items-center justify-between gap-2 border-t border-foreground/[.07] pt-2.5">
          <button
            type="button"
            onClick={() => pick(toIso(new Date()))}
            className="rounded-full px-3 py-1 text-[13px] font-medium text-primary hover:bg-primary/[.08]"
          >
            Bugün
          </button>
          {clearable && value && (
            <button
              type="button"
              onClick={() => pick('')}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] text-muted-foreground hover:bg-foreground/[.06]"
            >
              <X className="size-3.5" />
              Tarihi kaldır
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

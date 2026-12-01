import * as React from 'react';
import { AnimatePresence, m } from 'motion/react';
import { CaretDown } from '@phosphor-icons/react';
import { IconTile, type Tone } from '@/components/icon-tile';
import { cn } from '@/lib/utils';
import { EmbedCtx } from '@/components/ui/misc';
import { useMotionPrefs } from '@/lib/motion';
import { HelpLink, type HelpSection } from '@/components/HelpDialog';

/**
 * Ayarlar listesi (Apple Hesabı / Google Hesabı düzeni):
 * gruplar halinde satırlar; her satır başlık, kısa durum ve sağda bir ok taşır.
 * Satıra basınca ayrıntısı yerinde açılır, aynı anda yalnızca bir satır açık kalır.
 */
type Ctx = { open: string | null; setOpen: (id: string | null) => void };
const AccordionCtx = React.createContext<Ctx>({ open: null, setOpen: () => {} });

export function SettingsAccordion({ children, defaultOpen = null }: { children: React.ReactNode; defaultOpen?: string | null }) {
  const [open, setOpen] = React.useState<string | null>(defaultOpen);
  const value = React.useMemo(() => ({ open, setOpen }), [open]);
  return <AccordionCtx.Provider value={value}>{children}</AccordionCtx.Provider>;
}

export function SettingsGroup({
  title,
  footer,
  help,
  children,
  className,
}: {
  title?: React.ReactNode;
  footer?: React.ReactNode;
  /** Yeni tasarım: dipnot satırında yardım penceresinin bu konusunu açan küçük "Nasıl?" düğmesi. */
  help?: HelpSection;
  children: React.ReactNode;
  className?: string;
}) {
  const { evo } = useMotionPrefs();
  const helpRow = evo && help;
  return (
    <section className={cn('grid gap-2 lg:gap-1.5', className)}>
      {title && (
        <h2 className="px-4 text-[13px] font-semibold text-muted-foreground lg:px-1 lg:text-[12px] evo:pt-3 evo:text-foreground lg:evo:text-[13px]">{title}</h2>
      )}
      <div className="ui-card divide-y divide-foreground/[.07] overflow-hidden">
        {children}
        {/* Yeni tasarım: dipnot grubun içinde, alt satır (impeccable eleştirisi #7) */}
        {helpRow ? (
          <div className="flex items-start justify-between gap-3 bg-foreground/[.025] px-4 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
            <p className="min-w-0">{footer}</p>
            <HelpLink section={help} className="-my-px shrink-0 text-[12px]" />
          </div>
        ) : (
          footer && <p className="hidden bg-foreground/[.025] px-4 py-2.5 text-[12px] leading-relaxed text-muted-foreground evo:block">{footer}</p>
        )}
      </div>
      {footer && <p className="px-4 text-xs leading-relaxed text-muted-foreground lg:px-1 lg:text-[11.5px] evo:hidden">{footer}</p>}
    </section>
  );
}

export function SettingsRow({
  id,
  icon,
  leading,
  tone = 'primary',
  title,
  value,
  status,
  children,
  onOpen,
  action,
  alert,
}: {
  id: string;
  icon?: React.ElementType;
  tone?: Tone;
  title: React.ReactNode;
  /** Simge yerine gösterilecek öğe (örneğin kullanıcının avatarı) */
  leading?: React.ReactNode;
  /** Kapalıyken sağda görünen kısa değer: "••••••••", "2 anahtar", "3 cihaz" */
  value?: React.ReactNode;
  /** Başlığın altındaki tek satırlık durum */
  status?: React.ReactNode;
  /** Açılınca gösterilen ayrıntı; yoksa satır açılmaz */
  children?: React.ReactNode;
  onOpen?: () => void;
  /**
   * Yeni tasarım: kapalı satırda, okun solunda duran asıl eylem ("Aç", "Gör", "İndir").
   * Fonksiyon verilirse satırı açan `open` ile çağrılır. Satır açıkken gizlenir.
   */
  action?: React.ReactNode | ((c: { open: () => void }) => React.ReactNode);
  /** Yeni tasarım: simge kutusu yalnızca dikkat isteyen durumda renklenir (uyarı tonu). */
  alert?: boolean;
}) {
  const { open, setOpen } = React.useContext(AccordionCtx);
  const { evo } = useMotionPrefs();
  const isOpen = open === id;
  const panelId = `settings-${id}`;
  React.useEffect(() => {
    if (isOpen) onOpen?.();
  }, [isOpen]); // eslint-disable-line
  const toggle = () => setOpen(isOpen ? null : id);
  const panel = (
    <AnimatePresence initial={false}>
      {isOpen && children && (
        <m.div
          id={panelId}
          role="region"
          key="panel"
          className="overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.2, 0.9, 0.3, 1] }}
        >
          <div className="px-4 pb-5 pt-1 sm:pl-[68px] sm:pr-5 lg:pb-4 lg:pl-[52px] lg:pr-3.5">
            <EmbedCtx.Provider value={true}>{children}</EmbedCtx.Provider>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );

  if (evo) {
    // Yeni tasarım: nötr simge kutusu (renk yalnız durum için); durum ve asıl eylem kapalı satırda görünür.
    // Eylem açma düğmesinin içinde olamaz (düğme içinde düğme), bu yüzden kardeş öğe; ok yalnız fare için tıklanır.
    const Icon = icon;
    const act = !isOpen && action ? (typeof action === 'function' ? action({ open: () => setOpen(id) }) : action) : null;
    return (
      <div className={cn('transition-colors', isOpen && 'bg-foreground/[.025] evodark:bg-white/[.03]')}>
        <div className="flex items-center gap-2 pr-4 transition-colors hover:bg-foreground/[.03] sm:pr-5 lg:pr-3.5 [&:has(>button:focus-visible)]:bg-foreground/[.05]">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            onClick={toggle}
            className="flex min-w-0 flex-1 items-center gap-3.5 py-3.5 pl-4 text-left outline-none sm:pl-5 lg:min-h-12 lg:gap-3 lg:py-2 lg:pl-3.5"
          >
            {leading ??
              (Icon && (
                <span
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-[9px] lg:size-7 lg:rounded-[7px]',
                    alert
                      ? 'bg-warning/[.14] text-warning-fg evodark:bg-warning/[.18]'
                      : 'bg-foreground/[.06] text-secondary-foreground evodark:bg-white/[.08]',
                  )}
                >
                  <Icon size={17} weight="regular" className="lg:size-4" />
                </span>
              ))}
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-[15px] font-medium leading-tight text-foreground lg:text-[13px]">{title}</span>
              {status && <span className="truncate text-[13px] text-muted-foreground lg:text-[12.5px]">{status}</span>}
            </span>
            {value && <span className="hidden shrink-0 text-[13px] tabular-nums text-muted-foreground sm:block">{value}</span>}
          </button>
          {act && <div className="flex shrink-0 items-center">{act}</div>}
          <span aria-hidden onClick={toggle} className="grid shrink-0 cursor-pointer place-items-center self-stretch pl-1">
            <CaretDown size={14} weight="bold" className={cn('text-muted-foreground/70 transition-transform duration-300', isOpen && 'rotate-180')} />
          </span>
        </div>
        {panel}
      </div>
    );
  }

  return (
    <div className={cn('transition-colors', isOpen && 'bg-foreground/[.025] dark:bg-white/[.03]')}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={toggle}
        className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left outline-none transition-colors hover:bg-foreground/[.03] focus-visible:bg-foreground/[.05] sm:px-5 lg:min-h-12 lg:gap-3 lg:px-3.5 lg:py-2"
      >
        {leading ?? (icon && <IconTile icon={icon} tone={tone} size="sm" className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />)}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-[15px] font-medium leading-tight text-foreground lg:text-[13.5px]">{title}</span>
          {status && <span className="truncate text-[13px] text-muted-foreground lg:text-[12px]">{status}</span>}
        </span>
        {value && <span className="hidden shrink-0 text-[14px] text-muted-foreground sm:block lg:text-[13px]">{value}</span>}
        <CaretDown size={14} weight="bold" className={cn('shrink-0 text-muted-foreground/70 transition-transform duration-300', isOpen && 'rotate-180')} />
      </button>
      {panel}
    </div>
  );
}

/** Açık satırı kapatır (form kaydedilince). */
export function useCloseRow() {
  const { setOpen } = React.useContext(AccordionCtx);
  return React.useCallback(() => setOpen(null), [setOpen]);
}

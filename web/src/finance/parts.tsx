import {
  Airplane,
  ArrowsLeftRight,
  Bank,
  BookOpen,
  Buildings,
  ChartLine,
  CheckCircle,
  Cloud,
  Code,
  Coffee,
  Coins,
  CreditCard,
  Cube,
  Desktop,
  DeviceMobile,
  Diamond,
  FilmStrip,
  Flask,
  GameController,
  Gift,
  GlobeHemisphereWest,
  Handshake,
  HardDrives,
  House,
  Hourglass,
  Lightning,
  LockSimple,
  Megaphone,
  Money,
  MusicNotes,
  Palette,
  PencilSimple,
  PiggyBank,
  Receipt,
  Robot,
  Scales,
  SealCheck,
  ShoppingCart,
  Sparkle,
  Storefront,
  Tag,
  Truck,
  User,
  UsersThree,
  Wallet,
  Wrench,
  XCircle,
} from '@phosphor-icons/react';
import { cn, sqlDate } from '@/lib/utils';
import { statusName, type AccountType, type Entry, type Kind, type Status } from './model';

/** Hesap simgeleri: sunucuda yalnızca anahtar saklanır ("bank"), çizim burada yapılır. */
export const ICONS: Record<string, React.ElementType> = {
  cash: Money,
  bank: Bank,
  wallet: Wallet,
  card: CreditCard,
  piggy: PiggyBank,
  coins: Coins,
  exchange: ArrowsLeftRight,
  handshake: Handshake,
  storefront: Storefront,
  cart: ShoppingCart,
  receipt: Receipt,
  scales: Scales,
  truck: Truck,
  users: UsersThree,
  user: User,
  buildings: Buildings,
  house: House,
  globe: GlobeHemisphereWest,
  gamepad: GameController,
  gem: Diamond,
  megaphone: Megaphone,
  gift: Gift,
  chart: ChartLine,
  sparkle: Sparkle,
  robot: Robot,
  flask: Flask,
  cube: Cube,
  code: Code,
  server: HardDrives,
  cloud: Cloud,
  desktop: Desktop,
  phone: DeviceMobile,
  palette: Palette,
  music: MusicNotes,
  film: FilmStrip,
  pencil: PencilSimple,
  book: BookOpen,
  wrench: Wrench,
  lightning: Lightning,
  plane: Airplane,
  coffee: Coffee,
  tag: Tag,
};
export const ICON_KEYS = Object.keys(ICONS);
const FALLBACK: Record<AccountType, React.ElementType> = { asset: Wallet, liability: CreditCard, equity: PiggyBank, income: Coins, expense: Receipt };

/** Hesap türlerinin renkleri: varlık mavi, borç turuncu, özkaynak mor, gelir yeşil, gider pembe. */
export const TYPE_TONE: Record<AccountType, string> = {
  asset: 'bg-info/[.12] text-info',
  liability: 'bg-orange/[.13] text-orange',
  equity: 'bg-primary/[.12] text-primary',
  income: 'bg-success/[.13] text-success-fg',
  expense: 'bg-pink/[.13] text-pink',
};

export function AccountIcon({ icon, type, size = 'md', className }: { icon: string | null; type: AccountType; size?: 'sm' | 'md'; className?: string }) {
  const I = (icon && ICONS[icon]) || FALLBACK[type];
  return (
    <span
      className={cn('grid shrink-0 place-items-center', size === 'sm' ? 'size-6 rounded-[7px]' : 'size-8 rounded-[9px]', TYPE_TONE[type], className)}
      aria-hidden
    >
      <I weight="fill" className={size === 'sm' ? 'size-3.5' : 'size-[17px]'} />
    </span>
  );
}

/** Durum damgası: renkli, simgeli küçük hap. */
export function StatusStamp({ status, kind, className }: { status: Status; kind: Kind; className?: string }) {
  const I = status === 'paid' ? CheckCircle : status === 'pending' ? Hourglass : XCircle;
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium',
        status === 'paid'
          ? 'bg-success/[.12] text-success-fg'
          : status === 'pending'
            ? 'bg-warning/15 text-warning-fg'
            : 'bg-foreground/[.06] text-muted-foreground',
        className,
      )}
    >
      <I weight="fill" className="size-3.5" />
      {statusName(status, kind)}
    </span>
  );
}

/**
 * Onay damgası: kâğıda basılmış mühür gibi, hafif eğik, kesik çizgili çerçeve. Damgalı kayıt kilitlidir.
 * Panelin geri kalanı sade olduğu için finans sayfasında tek "süslü" öğe budur: kayıt listesine bakınca onaylılar hemen seçilir.
 */
export function ApprovalStamp({ e, users, compact, isNew }: { e: Entry; users: Record<string, string>; compact?: boolean; isNew?: boolean }) {
  if (!e.stamped_at) return null;
  const who = users[String(e.stamped_by)] || 'yönetici';
  return (
    <span
      title={`${who} onayladı · ${stampTime(e.stamped_at)}. Kayıt kilitli.`}
      className={cn(
        'fin-stamp inline-flex items-center',
        isNew && 'is-new',
        ' gap-1 whitespace-nowrap font-semibold text-success-fg',
        compact ? 'h-6 px-1.5 text-[11.5px]' : 'h-7 px-2 text-[12.5px]',
      )}
    >
      <SealCheck weight="fill" className={compact ? 'size-3.5' : 'size-4'} />
      Onaylı
      <LockSimple weight="bold" className="size-3 opacity-70" />
    </span>
  );
}

export const KIND_TONE: Record<Kind, string> = { expense: 'text-foreground', income: 'text-success-fg', transfer: 'text-muted-foreground' };
export const fileSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** Sunucudaki UTC zamanı Türkiye saatiyle yazar: "12 Kasım 2026, 11:20". */
const fmtStamp = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const stampTime = (v: string | null | undefined) => (v ? fmtStamp.format(sqlDate(v)) : '');

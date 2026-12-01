import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { createPortal } from 'react-dom';
import { SlotsCtx, useDesktop } from '@/components/shell';
import { Bell, ChevronRight, CircleHelp, LogOut, Monitor, Moon, PanelLeft, Search, ShieldAlert, ShieldCheck, Sparkles, Sun, UserRound } from 'lucide-react';
import { AppMark } from '@/components/brand';
import {
  DotsThreeCircle as PhMore,
  FileText as PhDoc,
  Files as PhReports,
  Flask as PhTests,
  Gauge as PhGauge,
  FolderSimple as PhProjects,
  GearSix as PhGear,
  HardDrives as PhServer,
  Kanban as PhKanban,
  ListMagnifyingGlass as PhLogs,
  MapTrifold as PhMap,
  Wallet as PhWallet,
  ShieldCheck as PhShield,
  SquaresFour as PhBoard,
  UsersThree as PhUsers,
} from '@phosphor-icons/react';
import { api, APP_NAME, SERVER_VERSION, type Me } from '@/lib/api';
import { toast } from 'sonner';
import { useApp } from '@/lib/app';
import { visible } from '@/lib/access';
import { ago } from '@/lib/labels';
import { routeOf, sentence } from '@/lib/notify';
import { markActivitySeen, refreshActivity, useActivity } from '@/lib/useActivity';
import type { Route } from '@/lib/router';
import { ACCENTS, type ThemeMode, type useTheme } from '@/lib/theme';
import { usePill } from '@/lib/usePill';
import { Pill } from '@/components/ui/pill';
import { useMotionPrefs } from '@/lib/motion';
import { useNavLoading } from '@/lib/netload';
import { SEARCH } from '@/components/ui/filter';
import { cn, lsGet, lsSet } from '@/lib/utils';
import { TONE_BG, type Tone } from '@/components/icon-tile';
import { Avatar, Badge, Kbd } from '@/components/ui/misc';
import { useHelp } from '@/components/HelpDialog';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tip,
} from '@/components/ui/menu';

/*
 * Düzen, Apple'ın Liquid Glass ilkelerini izler:
 *  - Masaüstünde (1024 px+) macOS penceresi gibi: pencereye yapışık cam kenar çubuğu, üstte birleşik araç çubuğu,
 *    altta durum çubuğu; içerik ortada sıkı paneller hâlinde.
 *  - Telefonda içerik kenardan kenara; üstte cam haplar, altta cam sekme çubuğu.
 *  - Gezinmede renk idareli kullanılır (tek renk simgeler, yalnızca seçili olan vurgu renginde); renk içeriğe aittir.
 *  - Köşeler eş merkezlidir: iç öğenin yarıçapı = dış yarıçap − aradaki boşluk.
 */

/* ---------- menü yapısı ---------- */
/** Kenar çubuğundaki alt satır: etkin projedeki konum (sistem yöneticisiyse o da) */
function whoAmI(me: Me): string {
  const where = me.project ? `${me.project.name} · ${me.project.owner ? 'sahip' : 'üye'}` : 'Projesiz';
  return me.system ? `${where} · sistem yöneticisi` : where;
}

export type NavItem = { route: Route; label: string; short: string; icon: React.ElementType; tone: Tone; admin?: boolean; editor?: boolean; desc: string };
export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Çalışma alanı',
    items: [
      { route: 'genel', label: 'Genel bakış', short: 'Genel', icon: PhGauge, tone: 'primary', desc: 'Projenin ve panelin durumu tek bakışta' },
      { route: 'pano', label: 'Pano', short: 'Pano', icon: PhBoard, tone: 'pink', desc: 'Fikirler, görseller ve bağlantılar' },
      { route: 'belge', label: 'Tasarım belgesi', short: 'Belge', icon: PhDoc, tone: 'info', desc: 'Oyun tasarım belgesi (GDD)' },
      { route: 'gorevler', label: 'Görevler', short: 'Görevler', icon: PhKanban, tone: 'orange', desc: 'Kilometre taşları ve görev tahtası' },
      {
        route: 'testler',
        label: 'Oyun testleri',
        short: 'Testler',
        icon: PhTests,
        tone: 'info',
        desc: 'Oyun testi oturumları, notlar ve kafa karışıklığı noktaları',
      },
      { route: 'raporlar', label: 'Raporlar', short: 'Raporlar', icon: PhReports, tone: 'teal', desc: 'Günlük PDF raporlar ve onaylı değişiklikler' },
      { route: 'finans', label: 'Finans', short: 'Finans', icon: PhWallet, tone: 'success', editor: true, desc: 'Gelir, gider, hesap planı ve mizan' },
      {
        route: 'proje',
        label: 'Proje ayarları',
        short: 'Proje',
        icon: PhGear,
        tone: 'teal',
        desc: 'Projenin adı, ekip, yetkiler, yapay zekâ ve rapor anahtarları',
      },
    ],
  },
  {
    group: 'Hesap',
    items: [
      {
        route: 'hesap',
        label: 'Hesabım ve güvenlik',
        short: 'Hesap',
        icon: PhShield,
        tone: 'success',
        desc: 'Şifre, iki adımlı doğrulama, geçiş anahtarları, oturumlar',
      },
    ],
  },
  {
    group: 'Yönetim',
    items: [
      { route: 'kullanicilar', label: 'Kullanıcılar', short: 'Hesaplar', icon: PhUsers, tone: 'teal', admin: true, desc: 'Bütün hesaplar ve sistem rolleri' },
      {
        route: 'projeler',
        label: 'Projeler',
        short: 'Projeler',
        icon: PhProjects,
        tone: 'pink',
        admin: true,
        desc: 'Geliştiricilerin projeleri, sahipleri ve alan kotası',
      },
      {
        route: 'sistem',
        label: 'Sistem ve güncelleme',
        short: 'Sistem',
        icon: PhServer,
        tone: 'primary',
        admin: true,
        desc: 'Sürüm, GitHub güncellemesi, yedekler ve güvenlik denetimi',
      },
      {
        route: 'kayitlar',
        label: 'Kayıtlar',
        short: 'Kayıtlar',
        icon: PhLogs,
        tone: 'warning',
        admin: true,
        desc: 'Son 100 olay: girişler, değişiklikler, güncellemeler',
      },
    ],
  },
  {
    group: 'Bilgi',
    items: [{ route: 'yol-haritasi', label: 'Yol haritası', short: 'Yol', icon: PhMap, tone: 'pink', desc: 'Panelin geçmiş ve gelecek sürümleri' }],
  },
];
const navOf = (r: Route) => {
  for (const g of NAV) for (const i of g.items) if (i.route === r) return { ...i, group: g.group };
  return { ...NAV[0].items[0], group: NAV[0].group };
};

const SPRING = 'duration-[460ms] ease-[cubic-bezier(.3,1.3,.45,1)] lg:duration-150 lg:ease-out';
/** Seçimin arkasındaki cam hap (kenar çubuğu ve sekme çubuğunda ortak). */
const PILL =
  'pointer-events-none absolute left-0 top-0 bg-white/75 shadow-[0_1px_2px_hsl(var(--shadow)/.08),0_4px_12px_-4px_hsl(var(--shadow)/.14),inset_0_1px_0_hsl(0_0%_100%/.95),inset_0_0_0_.5px_hsl(0_0%_100%/.6)] dark:bg-white/[.14] dark:shadow-[inset_0_1px_0_hsl(0_0%_100%/.2),inset_0_0_0_.5px_hsl(0_0%_100%/.08)] lg:bg-white/90 lg:shadow-[0_0_0_.5px_hsl(var(--foreground)/.08),0_1px_2px_hsl(var(--shadow)/.07)] lg:dark:bg-white/[.12] lg:dark:shadow-[inset_0_0_0_.5px_hsl(0_0%_100%/.1)]';

/**
 * Yeni tasarım (?evo=1) menü düzeni: önce ana sayfa, sonra işin akışına göre gruplar (üretim → işletme → ayarlar),
 * yönetim araçları en altta ve tek renk (gri). Öğeler ve yetkiler NAV'dakilerle aynı; yalnız sıra ve grup adları değişir.
 */
const EVO_GROUPS: { group: string; routes: Route[] }[] = [
  { group: '', routes: ['genel'] },
  { group: 'Üretim', routes: ['gorevler', 'testler', 'belge', 'pano'] },
  { group: 'İşletme', routes: ['finans', 'raporlar'] },
  { group: 'Ayarlar', routes: ['proje', 'hesap'] },
  { group: 'Yönetim', routes: ['kullanicilar', 'projeler', 'kayitlar', 'sistem'] },
  { group: 'Bilgi', routes: ['yol-haritasi'] },
];
/** Menü kutucuklarının rengi: her bölümün anlamına göre; yönetim araçları nötr gri (macOS Sistem Ayarları gibi). */
const EVO_TONE: Partial<Record<Route, Tone>> = {
  genel: 'primary',
  gorevler: 'orange',
  testler: 'info',
  belge: 'info',
  pano: 'pink',
  finans: 'success',
  raporlar: 'teal',
  proje: 'muted',
  hesap: 'primary',
  kullanicilar: 'muted',
  projeler: 'muted',
  kayitlar: 'muted',
  sistem: 'muted',
  'yol-haritasi': 'warning',
};
const ALL_ITEMS = NAV.flatMap(g => g.items);
const NAV_EVO: { group: string; items: NavItem[] }[] = EVO_GROUPS.map(g => ({
  group: g.group,
  items: g.routes.map(r => ALL_ITEMS.find(i => i.route === r)).filter((i): i is NavItem => !!i),
}));

/* ---------- logo ---------- */
function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <AppMark className="size-6 text-[13px]" />
      {!compact && <span className="truncate text-[13.5px] font-semibold tracking-[-0.02em]">{APP_NAME}</span>}
    </span>
  );
}

/* ---------- kenar çubuğu ---------- */
/** Menüde ↑/↓ bir sonraki sayfaya, Home/End ilk ve son sayfaya odaklanır (Tab tek tek gezmeye devam eder). */
function moveFocus(e: React.KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-on]')];
  const i = items.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[n].focus();
}
function NavList({ route, collapsed, onPick }: { route: Route; collapsed?: boolean; onPick: (r: Route) => void }) {
  const { me, update } = useApp();
  const [ref, pill, ready, rect] = usePill<HTMLElement>(`${route}|${collapsed}|${me.project?.id}|${me.system}`);
  const { evo } = useMotionPrefs();
  return (
    <nav ref={ref} className="relative grid gap-px px-2 pb-3 coarse:gap-0.5 coarse:px-2.5" aria-label="Ana menü" onKeyDown={moveFocus}>
      <Pill
        rect={rect}
        style={pill}
        ready={ready}
        className={cn(PILL, 'rounded-[7px] coarse:rounded-[15px]')}
        legacy={`transition-[transform,width,height] ${SPRING}`}
      />
      {(evo ? NAV_EVO : NAV).map(g => {
        const items = g.items.filter(i => visible(me, i.route));
        if (!items.length) return null;
        return (
          <React.Fragment key={g.group}>
            {!g.group ? null : collapsed ? (
              <div className="mx-auto my-2 h-px w-5 bg-foreground/10 first:hidden" />
            ) : (
              <div className="px-2 pb-1 pt-3.5 text-[11.5px] font-semibold text-muted-foreground first:pt-1 coarse:px-3 coarse:pb-1.5 coarse:pt-5 coarse:text-[12px]">
                {g.group}
              </div>
            )}
            {items.map(i => {
              const on = route === i.route;
              const badge = i.route === 'sistem' && update?.newer ? <Badge tone="success">yeni</Badge> : null;
              const btn = (
                <button
                  key={i.route}
                  type="button"
                  data-on={on}
                  onClick={() => onPick(i.route)}
                  aria-current={on ? 'page' : undefined}
                  className={cn(
                    'group relative flex h-7 w-full items-center gap-2 rounded-[7px] px-2 text-left text-[13px] text-secondary-foreground outline-offset-[-2px] coarse:h-10 coarse:gap-3 coarse:rounded-[15px] coarse:px-3 coarse:text-[14px] coarse:transition-colors',
                    on ? 'font-semibold text-foreground' : 'hover:bg-foreground/[.05] dark:hover:bg-white/[.06]',
                    // emil: basıldığı an .98, renk geçişi ease; apple: tepki bırakmayı beklemez
                    'evo:transition-[transform,background-color,color] evo:duration-[var(--dur-press)] evo:ease-[ease] evo:active:scale-[.98]',
                    collapsed && 'justify-center px-0',
                  )}
                >
                  {evo ? (
                    <span
                      data-tile
                      aria-hidden
                      className={cn(
                        'grid size-[22px] shrink-0 place-items-center rounded-[6px] bg-gradient-to-b from-white/[.18] to-transparent shadow-[inset_0_.5px_0_rgb(255_255_255/.35),0_1px_1.5px_hsl(var(--shadow)/.16)] transition-[opacity,filter] duration-[var(--dur-press)] ease-[ease] coarse:size-[28px] coarse:rounded-[8px]',
                        TONE_BG[EVO_TONE[i.route] || i.tone],
                        !on && 'opacity-[.82] [@media(hover:hover)]:group-hover:opacity-100',
                      )}
                    >
                      <i.icon size={14} weight="fill" className="text-white coarse:size-[18px]" />
                    </span>
                  ) : (
                    <i.icon
                      size={17}
                      weight={on ? 'fill' : 'regular'}
                      className={cn(
                        'shrink-0 coarse:transition-transform coarse:duration-300 coarse:group-active:scale-90',
                        on
                          ? 'text-primary'
                          : 'text-secondary-foreground/75 evo:transition-colors evo:duration-[var(--dur-press)] evo:[@media(hover:hover)]:group-hover:text-foreground/90',
                      )}
                    />
                  )}
                  {!collapsed && <span className="flex-1 truncate">{i.label}</span>}
                  {!collapsed && badge}
                  {collapsed && badge && i.route === 'sistem' && <span className="absolute right-1.5 top-1 size-1.5 rounded-full bg-success" />}
                </button>
              );
              return collapsed ? (
                <Tip key={i.route} label={i.label} side="right">
                  {btn}
                </Tip>
              ) : (
                btn
              );
            })}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

function SidebarFoot({ collapsed }: { collapsed?: boolean }) {
  const { me, go } = useApp();
  return (
    <button
      type="button"
      onClick={() => go('hesap')}
      className={cn(
        'group relative flex shrink-0 items-center gap-2 border-t border-foreground/[.07] px-3 py-2 text-left transition-colors hover:bg-foreground/[.04] dark:border-white/[.07]',
        collapsed && 'justify-center px-0',
      )}
    >
      <Avatar name={me.user} className="size-6 text-[10px]" />
      {!collapsed && (
        <span className="grid min-w-0 leading-tight">
          <b className="truncate text-[12.5px] font-semibold">{me.user}</b>
          <span className="truncate text-[11.5px] text-muted-foreground">
            {whoAmI(me)} · v{SERVER_VERSION}
          </span>
        </span>
      )}
      {!collapsed && (
        <ChevronRight
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 hidden size-3.5 -translate-y-1/2 translate-x-[-4px] text-muted-foreground opacity-0 transition-[opacity,transform] duration-[var(--dur-tip)] ease-[var(--ease-out)] evo:block [@media(hover:hover)]:group-hover:translate-x-0 [@media(hover:hover)]:group-hover:opacity-100"
        />
      )}
    </button>
  );
}

const LS_COLLAPSE = 'moganbox-ui2-sidebar';
export function useCollapsed(): [boolean, () => void] {
  const [c, setC] = React.useState(() => lsGet(LS_COLLAPSE) === '1');
  return [
    c,
    () =>
      setC(v => {
        lsSet(LS_COLLAPSE, v ? '0' : '1');
        return !v;
      }),
  ];
}

/** Pencereye yapışık cam kenar çubuğu (macOS kenar çubuğu gibi); daraltılınca simge şeridine döner. */
/** Etkin proje; birden çok projesi olan kişi buradan geçer (sayfa yeniden yüklenir, bütün veri yeni projeden gelir). */
function ProjectSwitcher() {
  const { me } = useApp();
  if (!me.project) return null;
  const list = me.projects || [];
  const pick = async (id: number) => {
    if (id === me.project?.id) return;
    try {
      await api('project_switch', { json: { id } });
      location.hash = '#/genel';
      location.reload();
    } catch (e: any) {
      toast.error(e?.message || String(e));
    }
  };
  const label = (
    <span className="flex min-w-0 items-center gap-2">
      <PhProjects className="size-4 shrink-0 text-muted-foreground evo:hidden" />
      {/* Baş harf CSS ile çizilir: metin olsaydı düğmenin görünen adına karışırdı (axe label-content-name-mismatch) */}
      <span
        data-project-tile
        aria-hidden
        data-letter={me.project.name.trim().charAt(0).toLocaleUpperCase('tr') || '·'}
        className="hidden size-5 shrink-0 place-items-center rounded-[6px] bg-primary/[.14] text-[11.5px] font-semibold text-primary shadow-[inset_0_0_0_.5px_hsl(var(--primary)/.25)] before:content-[attr(data-letter)] evo:grid"
      />
      <span className="truncate text-[13px] font-semibold text-foreground">{me.project.name}</span>
      {me.project.frozen && <span className="text-[11.5px] text-warning-fg">donduruldu</span>}
    </span>
  );
  return (
    <div className="border-b border-foreground/[.06] px-2 py-1.5">
      {list.length > 1 ? (
        <Menu>
          <MenuTrigger asChild>
            <button type="button" className="flex w-full items-center justify-between gap-2 rounded-[7px] px-1.5 py-1 text-left hover:bg-foreground/[.06]">
              <span className="sr-only">Proje: </span>
              {label}
              <span className="sr-only">. Projeyi değiştir</span>
              <ChevronRight className="size-3.5 shrink-0 rotate-90 text-muted-foreground" />
            </button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuLabel>Projeler</MenuLabel>
            {list.map(p => (
              <MenuItem key={p.id} onSelect={() => pick(p.id)}>
                {p.name}
                {p.id === me.project?.id && <span className="ml-auto text-xs text-muted-foreground">açık</span>}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      ) : (
        <div className="px-1.5 py-1">{label}</div>
      )}
    </div>
  );
}

export function Sidebar({ route, collapsed, toggle, onPick }: { route: Route; collapsed: boolean; toggle: () => void; onPick: (r: Route) => void }) {
  return (
    <div
      className={cn(
        'relative z-30 hidden shrink-0 transition-[width] duration-200 ease-[cubic-bezier(.2,.9,.3,1)] lg:block',
        collapsed ? 'w-[52px]' : 'w-[216px]',
        'side-shell',
      )}
    >
      <aside className="lg lg-live shell-side mat-chrome shell-island flex h-full flex-col overflow-hidden">
        <div className={cn('flex h-11 shrink-0 items-center border-b border-foreground/[.06]', collapsed ? 'justify-center' : 'justify-between pl-3 pr-1.5')}>
          {!collapsed && (
            <button type="button" onClick={() => onPick('genel')} className="rounded-[7px]">
              <Logo />
              <span className="sr-only"> · Genel bakış</span>
            </button>
          )}
          <Tip label={collapsed ? 'Menüyü aç' : 'Menüyü daralt'} side={collapsed ? 'right' : 'bottom'}>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? 'Menüyü aç' : 'Menüyü daralt'}
              aria-expanded={!collapsed}
              className="grid size-7 place-items-center rounded-[7px] text-muted-foreground transition-colors hover:bg-foreground/[.07] hover:text-foreground dark:hover:bg-white/[.1]"
            >
              <PanelLeft className="size-4" />
            </button>
          </Tip>
        </div>
        {!collapsed && <ProjectSwitcher />}
        <div className="min-h-0 flex-1 overflow-y-auto pt-2 scrollbar-thin evo:[mask-image:linear-gradient(to_bottom,#000_calc(100%-16px),transparent)]">
          <NavList route={route} collapsed={collapsed} onPick={onPick} />
        </div>
        <SidebarFoot collapsed={collapsed} />
      </aside>
    </div>
  );
}

/** Telefonda bütün sayfalar: alttan açılan cam sayfa (sheet). */
export function MobileNav({ open, setOpen, route, onPick }: { open: boolean; setOpen: (v: boolean) => void; route: Route; onPick: (r: Route) => void }) {
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/25 data-[state=open]:animate-fade-in dark:bg-black/50 lg:hidden" />
        <D.Content className="lg lg-thick fixed inset-x-2 bottom-2 z-50 flex max-h-[84dvh] flex-col rounded-[34px] outline-none data-[state=open]:animate-sheet-up lg:hidden">
          <D.Title className="sr-only">Menü</D.Title>
          <D.Description className="sr-only">Sayfalar arasında gezin</D.Description>
          <div className="mx-auto mb-2 mt-2.5 h-[5px] w-10 shrink-0 rounded-full bg-foreground/20" aria-hidden />
          <div className="min-h-0 flex-1 overflow-y-auto pt-1">
            <NavList
              route={route}
              onPick={r => {
                setOpen(false);
                onPick(r);
              }}
            />
          </div>
          <div className="shrink-0 px-5 pb-4 pt-2 text-xs text-muted-foreground">
            {APP_NAME} · v{SERVER_VERSION}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Telefonda altta yüzen cam sekme çubuğu; içerik altından kayar. */
const TABS: Route[] = ['genel', 'gorevler', 'belge', 'hesap'];
export function TabBar({ route, onPick, onMore }: { route: Route; onPick: (r: Route) => void; onMore: () => void }) {
  const active = TABS.includes(route) ? route : 'more';
  const [ref, pill, ready, rect] = usePill<HTMLDivElement>(active);
  const item =
    'relative flex flex-1 flex-col items-center justify-center gap-[3px] rounded-full text-[10.5px] font-medium transition-colors duration-200 active:scale-95';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(10px,env(safe-area-inset-bottom))] lg:hidden">
      <nav ref={ref} aria-label="Sekmeler" className="lg pointer-events-auto relative flex h-[64px] w-full max-w-[440px] items-stretch rounded-full p-[5px]">
        <Pill rect={rect} style={pill} ready={ready} className={cn(PILL, 'rounded-full')} legacy={`transition-[transform,width] ${SPRING}`} />
        {TABS.map(r => {
          const n = navOf(r),
            on = active === r;
          return (
            <button
              key={r}
              type="button"
              data-on={on}
              onClick={() => onPick(r)}
              aria-current={on ? 'page' : undefined}
              className={cn(item, on ? 'text-primary' : 'text-secondary-foreground')}
            >
              <n.icon size={23} weight={on ? 'fill' : 'regular'} />
              <span>{n.short}</span>
            </button>
          );
        })}
        <button
          type="button"
          data-on={active === 'more'}
          onClick={onMore}
          className={cn(item, active === 'more' ? 'text-primary' : 'text-secondary-foreground')}
        >
          <PhMore size={23} weight={active === 'more' ? 'fill' : 'regular'} />
          <span>Diğer</span>
        </button>
      </nav>
    </div>
  );
}

/* ---------- üst katman: yüzen cam haplar ---------- */
type Theme = ReturnType<typeof useTheme>;
/** Kısayol tuşu adı: Mac'te ⌘, ötekilerde Ctrl */
const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const BAR_BTN =
  'grid size-9 place-items-center rounded-full text-foreground/80 transition-[background-color,transform] duration-200 hover:bg-foreground/[.08] hover:text-foreground active:scale-90 dark:hover:bg-white/[.12] lg:size-7 lg:rounded-[7px] lg:transition-none lg:active:scale-100';

function Notifications() {
  const { me, update, isSystem, go } = useApp();
  const items: { icon: React.ElementType; tone: string; title: string; text: string; to: Route }[] = [];
  if (isSystem && update?.newer)
    items.push({
      icon: Sparkles,
      tone: 'bg-success',
      title: `Yeni sürüm: v${update.latest}`,
      text: 'Sistem sayfasından tek tıkla kurabilirsin.',
      to: 'sistem',
    });
  if (!me.totp)
    items.push({
      icon: ShieldAlert,
      tone: 'bg-warning',
      title: 'İki adımlı doğrulama kapalı',
      text: 'Şifren çalınsa bile hesabını korur. Açman önerilir.',
      to: 'hesap',
    });
  if (!me.passkeys)
    items.push({ icon: UserRound, tone: 'bg-primary', title: 'Geçiş anahtarı ekle', text: 'Parmak izi ya da yüz tanımayla şifresiz giriş.', to: 'hesap' });
  if (me.totp && me.recovery_left <= 3)
    items.push({
      icon: ShieldAlert,
      tone: 'bg-destructive',
      title: `${me.recovery_left} kurtarma kodu kaldı`,
      text: 'İki adımlı doğrulamayı kapatıp açarak yeni kodlar al.',
      to: 'hesap',
    });
  const [open, setOpen] = React.useState(false);
  const feed = useActivity(!!me.project);
  const count = items.length + feed.unread;
  const pick = (r: Route) => {
    setOpen(false);
    go(r);
  };
  return (
    <Popover
      open={open}
      onOpenChange={o => {
        setOpen(o);
        if (o && me.project) refreshActivity();
      }}
    >
      <Tip label="Bildirimler">
        <PopoverTrigger asChild>
          <button type="button" className={cn(BAR_BTN, 'relative')} aria-label={`Bildirimler${count ? ` (${count})` : ''}`}>
            <Bell className="size-[18px] lg:size-4" />
            {count > 0 && (
              <span className="absolute right-2 top-2 size-2 rounded-full bg-destructive shadow-[0_0_0_2px_hsl(var(--glass)/.9)] lg:right-1 lg:top-1 lg:size-1.5" />
            )}
          </button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent>
        <div className="flex items-center justify-between gap-2 px-5 pb-1 pt-4">
          <b className="text-[17px] font-semibold tracking-[-0.02em]">Bildirimler</b>
          {feed.unread > 0 ? (
            <button type="button" onClick={() => markActivitySeen()} className="text-[12.5px] font-medium text-primary hover:underline">
              Tümünü okundu say
            </button>
          ) : (
            count > 0 && <Badge tone="danger">{count}</Badge>
          )}
        </div>
        <div className="grid max-h-[60vh] overflow-y-auto p-2">
          {items.length > 0 && (
            <ul className="grid">
              {items.map(i => (
                <li key={i.title}>
                  <button
                    type="button"
                    onClick={() => pick(i.to)}
                    className="flex w-full gap-3 rounded-[18px] p-2.5 text-left transition-colors hover:bg-foreground/[.06] dark:hover:bg-white/[.08]"
                  >
                    <span
                      className={cn('grid size-9 shrink-0 place-items-center rounded-[11px] text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3)]', i.tone)}
                    >
                      <i.icon className="size-[18px]" />
                    </span>
                    <span className="grid gap-0.5">
                      <b className="text-[13.5px] font-semibold">{i.title}</b>
                      <span className="text-xs text-muted-foreground">{i.text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {feed.items.length > 0 && (
            <>
              <h3 className="px-2.5 pb-1 pt-2 text-[12px] font-semibold text-muted-foreground">Projede olanlar</h3>
              <ul className="grid">
                {feed.items.map(a => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => pick(routeOf(a.module))}
                      className="flex w-full items-start gap-2.5 rounded-[14px] px-2.5 py-2 text-left transition-colors hover:bg-foreground/[.06] dark:hover:bg-white/[.08]"
                    >
                      <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', a.unread ? 'bg-primary' : 'bg-transparent')} />
                      <span className="grid gap-0.5">
                        <span className={cn('text-[13px] leading-snug', a.unread ? 'font-semibold text-foreground' : 'text-secondary-foreground')}>
                          {sentence(a)}
                          {a.unread && <span className="sr-only"> (okunmadı)</span>}
                        </span>
                        {a.at && <span className="text-[11.5px] text-muted-foreground">{ago(new Date(a.at))}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!items.length && !feed.items.length && (
            <p className="px-3 pb-6 pt-4 text-center text-[13px] text-muted-foreground">Her şey yolunda. Yeni bildirim yok.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeMenu({ theme }: { theme: Theme }) {
  return (
    <Menu>
      <Tip label="Görünüm">
        <MenuTrigger asChild>
          <button type="button" className={BAR_BTN} aria-label="Görünüm">
            {theme.isDark ? <Moon className="size-[18px] lg:size-4" /> : <Sun className="size-[18px] lg:size-4" />}
          </button>
        </MenuTrigger>
      </Tip>
      <MenuContent>
        <MenuLabel>Tema</MenuLabel>
        <MenuRadioGroup value={theme.theme} onValueChange={v => theme.setTheme(v as ThemeMode)}>
          <MenuRadioItem value="light">
            <Sun />
            Açık
          </MenuRadioItem>
          <MenuRadioItem value="dark">
            <Moon />
            Koyu
          </MenuRadioItem>
          <MenuRadioItem value="auto">
            <Monitor />
            Sisteme uy
          </MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuLabel>Vurgu rengi</MenuLabel>
        <div className="flex gap-2.5 px-2 pb-2 pt-1.5">
          {ACCENTS.map(([id, name, c]) => (
            <Tip key={id} label={name}>
              <button
                type="button"
                onClick={() => theme.setAccent(id)}
                aria-label={`Vurgu rengi: ${name}`}
                aria-pressed={theme.accent === id}
                className={cn(
                  'size-5 rounded-full shadow-[inset_0_1px_0_rgb(255_255_255/.45),inset_0_-3px_5px_-2px_rgb(0_0_0/.25)] ring-offset-2 ring-offset-transparent transition-transform duration-200 hover:scale-110 active:scale-95',
                  theme.accent === id && 'ring-2',
                )}
                style={{ background: c, ['--tw-ring-color' as any]: c }}
              />
            </Tip>
          ))}
        </div>
      </MenuContent>
    </Menu>
  );
}

function AccountMenu({ onSearch, onLogout, desktop }: { onSearch: () => void; onLogout: () => void; desktop?: boolean }) {
  const { me, go } = useApp();
  const { evo } = useMotionPrefs();
  const [help, showHelp] = useHelp();
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            className={cn(
              'pointer-events-auto relative grid shrink-0 place-items-center rounded-full transition-transform duration-200 hover:brightness-105',
              desktop ? 'size-7' : 'lg size-11 active:scale-90',
            )}
            aria-label="Hesap menüsü"
          >
            <Avatar name={me.user} className={desktop ? 'size-6 text-[10px]' : 'size-[34px]'} />
            {!desktop && <span className="absolute bottom-0.5 right-0.5 size-2.5 rounded-full bg-success shadow-[0_0_0_2px_hsl(var(--glass)/.9)]" />}
          </button>
        </MenuTrigger>
        <MenuContent className="w-60">
          <div className="flex items-center gap-2.5 px-2 pb-2 pt-2">
            <Avatar name={me.user} className="size-8" />
            <div className="grid min-w-0 gap-0.5">
              <b className="truncate text-[13.5px] font-semibold">{me.user}</b>
              <span className="text-[11.5px] text-muted-foreground">{whoAmI(me)}</span>
            </div>
          </div>
          <MenuSeparator />
          <MenuItem onSelect={() => go('hesap')}>
            <ShieldCheck />
            Hesabım ve güvenlik
          </MenuItem>
          <MenuItem onSelect={onSearch}>
            <Search />
            Ara ve komut ver{' '}
            <span className="ml-auto">
              <Kbd>{MOD} K</Kbd>
            </span>
          </MenuItem>
          {/* Yeni tasarım: uygulama içi yardım (impeccable eleştirisi, sezgisel ilke 10) */}
          {evo && (
            <MenuItem onSelect={() => showHelp()}>
              <CircleHelp />
              Yardım
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem danger onSelect={onLogout}>
            <LogOut />
            Çıkış yap
          </MenuItem>
        </MenuContent>
      </Menu>
      {evo && help}
    </>
  );
}

/** Telefon ve tablet: içeriğin üstünde yüzen cam haplar. */
export function Header({ route, theme, onSearch, onLogout }: { route: Route; theme: Theme; onSearch: () => void; onLogout: () => void }) {
  const n = navOf(route);
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-[72px] items-center gap-2 px-3 sm:px-5 lg:hidden">
      {/* Konum */}
      <nav aria-label="Konum" className="lg pointer-events-auto flex h-11 min-w-0 items-center gap-1.5 rounded-full px-4 text-[13.5px]">
        <n.icon size={18} weight="fill" className="shrink-0 text-primary" />
        <span className="hidden truncate text-muted-foreground sm:inline">{n.group}</span>
        <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground/60 sm:block" />
        <span className="truncate font-semibold">{n.label}</span>
      </nav>
      <div className="flex-1" />
      {/* Arama */}
      <button
        type="button"
        onClick={onSearch}
        className="lg pointer-events-auto hidden h-11 w-60 items-center gap-2 rounded-full px-4 text-[13.5px] text-muted-foreground transition-transform duration-200 hover:brightness-105 active:scale-[.98] md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Ara</span>
        <Kbd>{MOD} K</Kbd>
      </button>
      {/* Eylemler: aynı camı paylaşan grup */}
      <div className="lg pointer-events-auto flex h-11 items-center gap-0.5 rounded-full px-1">
        <Tip label={`Ara (${MOD}+K)`}>
          <button type="button" className={cn(BAR_BTN, 'md:hidden')} onClick={onSearch} aria-label="Ara">
            <Search className="size-[18px]" />
          </button>
        </Tip>
        <Notifications />
        <ThemeMenu theme={theme} />
      </div>
      <AccountMenu onSearch={onSearch} onLogout={onLogout} />
    </header>
  );
}

/**
 * Masaüstü: pencerenin birleşik araç çubuğu (macOS). Solda sayfa başlığı, yanında sayfanın kendi eylemleri
 * (PageHeader buraya taşınır), sağda arama, bildirimler, görünüm ve hesap.
 */
export function Toolbar({
  route,
  theme,
  onSearch,
  onLogout,
  titleRef,
  actionsRef,
}: {
  route: Route;
  theme: Theme;
  onSearch: () => void;
  onLogout: () => void;
  titleRef: (el: HTMLDivElement | null) => void;
  actionsRef: (el: HTMLDivElement | null) => void;
}) {
  const n = navOf(route);
  const { evo } = useMotionPrefs();
  return (
    <header className="lg shell-bar mat-chrome shell-island relative z-20 hidden h-11 shrink-0 items-center gap-2 pl-4 pr-2 evo:pl-2.5 lg:flex">
      <div className="flex min-w-0 max-w-[40%] shrink-0 items-center gap-2">
        {evo ? (
          <span
            aria-hidden
            className={cn(
              'grid size-[22px] shrink-0 place-items-center rounded-[6px] bg-gradient-to-b from-white/[.18] to-transparent shadow-[inset_0_.5px_0_rgb(255_255_255/.35),0_1px_1.5px_hsl(var(--shadow)/.16)]',
              TONE_BG[EVO_TONE[route] || n.tone],
            )}
          >
            <n.icon size={14} weight="fill" className="text-white" />
          </span>
        ) : (
          <n.icon size={16} weight="fill" className="shrink-0 text-primary" aria-hidden />
        )}
        <div ref={titleRef} data-slot="title" className="flex min-w-0 items-baseline gap-2" />
        <h1 className="tb-fallback truncate text-[14px] font-semibold tracking-[-0.015em]">{n.label}</h1>
      </div>
      <div ref={actionsRef} data-slot="actions" className="flex min-w-0 flex-1 items-center justify-end gap-1.5 overflow-x-clip" />
      <span className="mx-1 h-4 w-px shrink-0 bg-foreground/15 evo:hidden" aria-hidden />
      <button
        type="button"
        onClick={onSearch}
        className={cn(
          'flex h-7 w-36 shrink-0 items-center gap-1.5 rounded-[7px] bg-foreground/[.06] px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-foreground/[.09] dark:bg-white/[.08] xl:w-52 2xl:w-60',
          SEARCH,
          'evo:ml-1 evo:px-2.5',
        )}
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Ara</span>
        <Kbd>{MOD} K</Kbd>
      </button>
      <Notifications />
      <ThemeMenu theme={theme} />
      <AccountMenu onSearch={onSearch} onLogout={onLogout} desktop />
      {evo && <TopLoader />}
    </header>
  );
}

/**
 * Sayfa geçişi yükleme çizgisi (yeni tasarım): araç çubuğu adasının alt kenarında ince çizgi. Yalnız sayfa değişiminden
 * sonra 150 ms'yi aşan istek varken görünür; hızlı başlar, %85'e yavaşlar, bitince tamamlanıp solar (docs/MOTION.md).
 */
function TopLoader() {
  const on = useNavLoading();
  const [st, setSt] = React.useState<'idle' | 'loading' | 'done'>('idle');
  React.useEffect(() => {
    if (on) {
      setSt('loading');
      return;
    }
    // Zincir isteklerde çizgi geri küçülmesin: 100 ms içinde yeni istek gelirse "loading" sürer
    let t2: ReturnType<typeof setTimeout> | undefined;
    const t1 = setTimeout(() => {
      setSt(s => (s === 'loading' ? 'done' : s));
      // tamamlanma 120 ms + gecikmeli solma 120 + 140 ms, ardından boşta
      t2 = setTimeout(() => setSt(s => (s === 'done' ? 'idle' : s)), 300);
    }, 100);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [on]);
  return (
    <>
      <span aria-hidden data-top-loader data-state={st} className="top-loader">
        <span />
      </span>
      <span role="status" className="sr-only">
        {st === 'loading' ? 'Sayfa yükleniyor' : ''}
      </span>
    </>
  );
}

/** Masaüstü: pencerenin altındaki durum çubuğu. Sayfalar <Status> ile solundaki yuvaya bilgi koyar. */
/**
 * Alt durum çubuğu. Sayfalar `<Status>` ile kendi bilgilerini yazar. Yeni tasarımda (impeccable eleştirisi #12)
 * sayfa bir şey yazmadığında boş kalmaz: etkin proje, giriş yapan kişi ve bağlantı durumu görünür
 * (yuva boşken CSS `peer-empty` ile); sürüm sağ kenarda sessiz küçük metin olur.
 */
export function StatusBar({ statusRef }: { statusRef: (el: HTMLDivElement | null) => void }) {
  const { me } = useApp();
  const { evo } = useMotionPrefs();
  const [online, setOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  React.useEffect(() => {
    if (!evo) return;
    const f = () => setOnline(navigator.onLine !== false);
    f();
    addEventListener('online', f);
    addEventListener('offline', f);
    return () => {
      removeEventListener('online', f);
      removeEventListener('offline', f);
    };
  }, [evo]);
  return (
    <footer className="lg shell-bar shell-status mat-chrome shell-island relative z-20 hidden h-[26px] shrink-0 items-center gap-4 px-3.5 text-[11.5px] text-muted-foreground lg:flex">
      <div ref={statusRef} data-slot="status" className="peer flex min-w-0 flex-1 items-center gap-4 overflow-hidden evo:empty:hidden" />
      {evo && (
        <div className="hidden min-w-0 flex-1 items-center gap-4 overflow-hidden peer-empty:flex" data-status-default>
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span>Proje</span>
            <b className="truncate font-medium text-secondary-foreground">{me.project?.name || 'Projesiz'}</b>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <Avatar name={me.user} className="size-4 text-[8px]" />
            <span className="truncate text-secondary-foreground">{me.user}</span>
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap" role="status">
            <span aria-hidden className={cn('size-[7px] rounded-full', online ? 'bg-success' : 'bg-destructive')} />
            {online ? 'Bağlı' : 'Bağlantı yok'}
          </span>
        </div>
      )}
      {evo ? (
        <span className="ml-auto shrink-0 tabular-nums" title={`${APP_NAME} v${SERVER_VERSION}`}>
          v{SERVER_VERSION}
        </span>
      ) : (
        <span className="shrink-0">
          {APP_NAME} v{SERVER_VERSION}
        </span>
      )}
    </footer>
  );
}

/* ---------- sayfa gövdesi ve başlığı ---------- */
/** Kaydırılan sayfa. Telefonda içerik cam hapların ve sekme çubuğunun altından geçer; masaüstünde araç çubuğunun altında başlar. */
const PAGE_PAD = 'px-4 pb-32 pt-[88px] sm:px-6 lg:px-3 lg:pb-4 lg:pt-3';
export function Page({ children, className, wide }: { children: React.ReactNode; className?: string; wide?: boolean }) {
  return (
    <div className="h-full overflow-y-auto outline-none scrollbar-thin" tabIndex={0}>
      <div className={cn('mx-auto grid w-full gap-4 lg:gap-2.5', PAGE_PAD, wide ? 'max-w-[1600px] lg:max-w-none' : 'max-w-[1280px]', className)}>
        {children}
      </div>
    </div>
  );
}

/** Sayfa başlığı ve eylemleri. Masaüstünde pencerenin araç çubuğuna taşınır; telefonda sayfanın başında durur. */
export function PageHeader({ title, desc, children }: { title: React.ReactNode; desc?: React.ReactNode; children?: React.ReactNode }) {
  const slots = React.useContext(SlotsCtx);
  const desk = useDesktop();
  if (desk && slots.title && slots.actions)
    return (
      <>
        {createPortal(
          <>
            <h1 className="truncate text-[14px] font-semibold tracking-[-0.015em] text-foreground">{title}</h1>
            {desc && <span className="hidden truncate text-[12px] text-muted-foreground 2xl:inline">{desc}</span>}
          </>,
          slots.title,
        )}
        {children && createPortal(<div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 pl-2">{children}</div>, slots.actions)}
      </>
    );
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pb-1">
      <div className="grid min-w-0 gap-1.5">
        <h1 className="text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-foreground sm:text-[34px]">{title}</h1>
        {desc && <div className="text-[15px] text-muted-foreground">{desc}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

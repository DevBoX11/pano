import { ReauthPrompt } from '@/components/ReauthPrompt';
import { useEffect, useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { AnimatePresence, m } from 'motion/react';
import { CheckSquare, CircleHelp, ClipboardCopy, CornerDownLeft, FileDown, FilePlus2, LogOut, Monitor, Moon, Search, Sparkles, Sun } from 'lucide-react';
import { api, APP_NAME, BOOT, type Me } from '@/lib/api';
import { AppCtx, type Check } from '@/lib/app';
import { useRoute, type Route } from '@/lib/router';
import { useTheme, type ThemeMode } from '@/lib/theme';
import { sendCmd, type Cmd } from '@/lib/ui';
import { Kbd } from '@/components/ui/misc';
import { Header, MobileNav, NAV, Sidebar, StatusBar, TabBar, Toolbar, useCollapsed } from '@/components/layout';
import { SlotsCtx } from '@/components/shell';
import { HELP_TOPICS, useHelp } from '@/components/HelpDialog';
import { cn } from '@/lib/utils';
import { DUR, EASE, useMotionPrefs } from '@/lib/motion';
import { TasksView } from '@/views/TasksView';
import { DocView } from '@/views/DocView';
import { BoardScreen } from '@/board/BoardScreen';
import { OverviewView } from '@/views/OverviewView';
import { AccountView } from '@/views/AccountView';
import { UsersView } from '@/views/UsersView';
import { SystemView } from '@/views/SystemView';
import { ProjectsView } from '@/views/ProjectsView';
import { ProjectView } from '@/views/ProjectView';
import { NoProject } from '@/views/NoProject';
import { can, routeModule, visible } from '@/lib/access';
import { LogsView } from '@/views/LogsView';
import { FinanceView } from '@/finance/FinanceView';
import { RoadmapView } from '@/views/RoadmapView';
import { PlaytestsView } from '@/tasks/PlaytestsView';
import { ReportsView } from '@/reports/ReportsView';
import { FocusTimer } from '@/tasks/focus';

export function App() {
  const { evo } = useMotionPrefs();
  const [me, setMe] = useState<Me>(
    () => BOOT.me || { id: 0, user: '?', role: 'user', roleLabel: '', totp: false, recovery_left: 0, passkeys: 0, project: null, projects: [] },
  );
  const isSystem = !!me.system;
  const theme = useTheme();
  const [route, go] = useRoute();
  const [collapsed, toggle] = useCollapsed();
  const [mobile, setMobile] = useState(false);
  const [palette, setPalette] = useState(false);
  const [update, setUpdate] = useState<Check>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(p => !p);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  // Yönetici için yeni sürüm denetimi (sunucu 6 saat önbelleğe alır)
  useEffect(() => {
    if (!isSystem) return;
    api<{ check: Check }>('gh_check', { json: { auto: true } })
      .then(r => setUpdate(r.check || null))
      .catch(() => {});
  }, [isSystem]);

  const view: Route = visible(me, route) ? route : 'genel';
  // Sayfanın yetkisi: düzenleme, silme ve sahiplik o sayfanın modülüne göre (genel bakış görevlere bakar)
  const mod = routeModule[view] || 'tasks';
  const readOnly = !can(me, mod, 'edit');
  const canDelete = can(me, mod, 'delete');
  const isAdmin = can(me, mod, 'owner');
  useEffect(() => {
    const n = NAV.flatMap(g => g.items).find(i => i.route === view);
    document.title = `${n ? n.label : 'Pano'} · ${APP_NAME}`;
  }, [view]);

  const logout = async () => {
    try {
      await api('logout', { json: {} });
    } catch {
      /* yine de yenile */
    }
    location.reload();
  };
  const [slotTitle, setSlotTitle] = useState<HTMLElement | null>(null);
  const [slotActions, setSlotActions] = useState<HTMLElement | null>(null);
  const [slotStatus, setSlotStatus] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ title: slotTitle, actions: slotActions, status: slotStatus }), [slotTitle, slotActions, slotStatus]);
  const ctx = useMemo(
    () => ({ me, setMe, isAdmin, isSystem, readOnly, canDelete, go, update, setUpdate }),
    [me, isAdmin, isSystem, readOnly, canDelete, update], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <AppCtx.Provider value={ctx}>
      <ReauthPrompt />
      <div className="relative flex h-full">
        {/* Zemin: cam yüzeylerin rengini aldığı yumuşak ışıma */}
        <div aria-hidden className="ambient" />
        <Sidebar route={view} collapsed={collapsed} toggle={toggle} onPick={go} />
        <MobileNav open={mobile} setOpen={setMobile} route={view} onPick={go} />
        <SlotsCtx.Provider value={slots}>
          <div className="relative flex min-w-0 flex-1 flex-col evo:lg:gap-2 evo:lg:p-2">
            <Toolbar route={view} theme={theme} onSearch={() => setPalette(true)} onLogout={logout} titleRef={setSlotTitle} actionsRef={setSlotActions} />
            <div className="relative min-h-0 flex-1">
              {/* İçerik katmanı: kenardan kenara; cam katmanın altından kayar */}
              <main className={cn('absolute inset-0', view !== 'belge' && view !== 'pano' && 'edge-fade')}>
                <AnimatePresence mode="wait" initial={false}>
                  <m.div
                    key={view}
                    className={cn('absolute inset-0', view === 'belge' && 'px-3 pb-[88px] pt-[76px] sm:px-5 lg:p-2')}
                    // Yeni tasarım: eski sayfanın çıkışı beklenmez, yeni sayfa 120 ms solarak gelir (emil: sık geçiş; impeccable: koreografi yok)
                    initial={evo ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                    animate={evo ? { opacity: 1, transition: { duration: DUR.page, ease: EASE.out } } : { opacity: 1, scale: 1 }}
                    exit={evo ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.2, 0.9, 0.3, 1] }}
                  >
                    {view === 'genel' ? (
                      <OverviewView />
                    ) : view === 'gorevler' ? (
                      <TasksView readOnly={readOnly} onOpenDoc={() => go('belge')} />
                    ) : view === 'testler' ? (
                      <PlaytestsView />
                    ) : view === 'belge' ? (
                      <DocView readOnly={readOnly} />
                    ) : view === 'pano' ? (
                      <BoardScreen readOnly={readOnly} />
                    ) : view === 'hesap' ? (
                      <AccountView />
                    ) : routeModule[view] && !me.project ? (
                      <NoProject />
                    ) : view === 'kullanicilar' ? (
                      <UsersView />
                    ) : view === 'projeler' ? (
                      <ProjectsView />
                    ) : view === 'proje' ? (
                      <ProjectView />
                    ) : view === 'sistem' ? (
                      <SystemView />
                    ) : view === 'kayitlar' ? (
                      <LogsView />
                    ) : view === 'finans' ? (
                      <FinanceView />
                    ) : view === 'raporlar' ? (
                      <ReportsView />
                    ) : (
                      <RoadmapView />
                    )}
                  </m.div>
                </AnimatePresence>
              </main>
              {/* Cam katman: kaydırma kenarı + yüzen haplar + (telefonda) sekme çubuğu */}
              {view !== 'belge' && view !== 'pano' && <div aria-hidden className="scroll-edge lg:hidden" />}
              {view !== 'belge' && view !== 'pano' && <div aria-hidden className="scroll-edge scroll-edge-bottom lg:hidden" />}
              <Header route={view} theme={theme} onSearch={() => setPalette(true)} onLogout={logout} />
              <TabBar route={view} onPick={go} onMore={() => setMobile(true)} />
            </div>
            <StatusBar statusRef={setSlotStatus} />
          </div>
        </SlotsCtx.Provider>
      </div>
      {me.id > 0 && <FocusTimer />}
      <CommandPalette open={palette} setOpen={setPalette} view={view} go={go} me={me} setTheme={theme.setTheme} logout={logout} />
    </AppCtx.Provider>
  );
}

function CommandPalette({
  open,
  setOpen,
  view,
  go,
  me,
  setTheme,
  logout,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  view: Route;
  go: (r: Route) => void;
  me: Me;
  setTheme: (t: ThemeMode) => void;
  logout: () => void;
}) {
  const { evo } = useMotionPrefs();
  const [helpDlg, showHelp] = useHelp();
  const run = (fn: () => void) => () => {
    setOpen(false);
    setTimeout(fn, 60);
  };
  const cmd = (c: Cmd, r: Route) =>
    run(() => {
      go(r);
      setTimeout(() => sendCmd(c), view === r ? 0 : 320);
    });
  const items = useMemo(
    () =>
      [
        ...NAV.flatMap(g =>
          g.items.filter(i => visible(me, i.route)).map(i => ({ group: 'Sayfalar', label: i.label, hint: i.desc, icon: i.icon, run: run(() => go(i.route)) })),
        ),
        ...(can(me, 'tasks', 'edit')
          ? [
              { group: 'Eylemler', label: 'Yeni görev', icon: CheckSquare, run: cmd('new-task', 'gorevler') },
              { group: 'Eylemler', label: 'Belgeden görev çıkar', icon: Sparkles, run: cmd('import-doc', 'gorevler') },
            ]
          : []),
        ...(can(me, 'gdd', 'edit') ? [{ group: 'Eylemler', label: 'Belgeye yeni bölüm ekle', icon: FilePlus2, run: cmd('new-section', 'belge') }] : []),
        { group: 'Eylemler', label: 'Haftalık özeti kopyala', icon: ClipboardCopy, run: cmd('copy-summary', 'gorevler') },
        { group: 'Eylemler', label: 'Belgeyi Markdown olarak indir', icon: FileDown, run: cmd('export-doc', 'belge') },
        { group: 'Eylemler', label: 'Görevleri Markdown olarak indir', icon: FileDown, run: cmd('export-tasks', 'gorevler') },
        { group: 'Eylemler', label: 'Belgeyi PDF olarak indir', icon: FileDown, run: cmd('export-doc-pdf', 'belge') },
        { group: 'Eylemler', label: 'Görevleri PDF olarak indir', icon: FileDown, run: cmd('export-tasks-pdf', 'gorevler') },
        { group: 'Tema', label: 'Açık tema', icon: Sun, run: run(() => setTheme('light')) },
        { group: 'Tema', label: 'Koyu tema', icon: Moon, run: run(() => setTheme('dark')) },
        { group: 'Tema', label: 'Sisteme uyan tema', icon: Monitor, run: run(() => setTheme('auto')) },
        // Yeni tasarım: yardım konuları komut menüsünden de açılır (üçüncü eleştiri turu)
        ...(evo ? HELP_TOPICS.map(t => ({ group: 'Yardım', label: `Yardım: ${t.title}`, icon: CircleHelp, run: run(() => showHelp(t.id)) })) : []),
        { group: 'Diğer', label: 'Çıkış yap', icon: LogOut, run: run(logout) },
      ] as { group: string; label: string; hint?: string; icon: any; run: () => void }[],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- komut listesi yalnızca görünüm ve yetki değişince yeniden kurulur
    [me, view, evo],
  );
  const groups = [...new Set(items.map(i => i.group))];
  return (
    <>
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Ara ve komut ver"
        overlayClassName="fixed inset-0 z-40 bg-black/20 animate-fade-in dark:bg-black/45 evo:animate-none"
        contentClassName="lg lg-thick fixed inset-x-0 top-[13vh] z-50 mx-auto w-[min(620px,calc(100vw-24px))] overflow-hidden rounded-[14px] lg:top-[16vh] lg:w-[580px] lg:rounded-[12px] text-popover-foreground animate-pop-in mat-overlay evo:animate-none"
      >
        <div className="flex items-center gap-3 border-b border-foreground/[.08] px-5 lg:gap-2.5 lg:px-3.5">
          <Search className="size-[18px] text-muted-foreground" />
          <Command.Input
            autoFocus
            placeholder="Sayfa, eylem ya da tema ara…"
            className="h-[58px] flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted-foreground lg:h-11 lg:text-[15px]"
          />
          <Kbd>Esc</Kbd>
        </div>
        <Command.List className="max-h-[56vh] overflow-y-auto p-2 scrollbar-thin lg:p-1.5">
          <Command.Empty className="py-10 text-center text-[13px] text-muted-foreground">Sonuç yok.</Command.Empty>
          {groups.map(g => (
            <Command.Group
              key={g}
              heading={g}
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground"
            >
              {items
                .filter(i => i.group === g)
                .map(i => (
                  <Command.Item
                    key={i.label}
                    value={i.label + ' ' + (i.hint || '')}
                    onSelect={i.run}
                    className="group flex cursor-default items-center gap-3 rounded-[10px] px-2.5 py-2 text-[13.5px] lg:gap-2.5 lg:rounded-[7px] lg:px-2 lg:py-1 lg:text-[13px] data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground"
                  >
                    <span className="grid size-8 place-items-center rounded-[10px] bg-foreground/[.07] lg:size-6 lg:rounded-[6px] lg:[&_svg]:size-3.5 text-secondary-foreground group-data-[selected=true]:bg-white/20 group-data-[selected=true]:text-primary-foreground dark:bg-white/[.1]">
                      <i.icon className="size-4" />
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span className="font-medium">{i.label}</span>
                      {i.hint && <span className="truncate text-xs text-muted-foreground group-data-[selected=true]:text-primary-foreground/75">{i.hint}</span>}
                    </span>
                    <CornerDownLeft className="size-3.5 opacity-0 group-data-[selected=true]:opacity-80" />
                  </Command.Item>
                ))}
            </Command.Group>
          ))}
        </Command.List>
        <div className="flex items-center gap-4 border-t border-foreground/[.08] px-5 py-3 text-[11.5px] text-muted-foreground">
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> seç
          </span>
          <span>
            <Kbd>Enter</Kbd> çalıştır
          </span>
        </div>
      </Command.Dialog>
      {helpDlg}
    </>
  );
}

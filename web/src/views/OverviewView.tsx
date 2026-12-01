import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  CalendarCheck,
  CaretRight,
  ChartLineUp,
  ChartPieSlice,
  CheckCircle,
  FileText,
  FlagBanner,
  HardDrives,
  Kanban,
  Lightning,
  PencilSimpleLine,
  Pulse,
  RocketLaunch,
  ShieldCheck,
  Sparkle,
  TrendUp,
  WarningCircle,
} from '@phosphor-icons/react';
import { api, APP_NAME, SERVER_VERSION } from '@/lib/api';
import { useApp } from '@/lib/app';
import { gddClean, gddTemplate, STATUS, STATUS_SCORE, statusLabel, type Gdd } from '@/lib/gdd';
import { ago, logLabel } from '@/lib/labels';
import { logsByDay, velocity } from '@/lib/stats';
import { can } from '@/lib/access';
import { useMotionPrefs } from '@/lib/motion';
import { routeOf, sentence, type Activity } from '@/lib/notify';
import type { Route } from '@/lib/router';
import { useActivity } from '@/lib/useActivity';
import { forecast, msProgress, tasksClean, tasksTemplate, week, type Board } from '@/lib/tasks';
import { cn, daysUntil, fmtDay, sqlDate } from '@/lib/utils';
import { Page } from '@/components/layout';
import { AreaTrend, Bars, C, Donut, Gauge, Legend, Spark, type Hue } from '@/components/charts';
import { IconTile, type Tone } from '@/components/icon-tile';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardBody, CardHeader, Empty, Progress, Skeleton } from '@/components/ui/misc';

type Log = { created_at: string; event: string; ip: string; detail: string; username: string | null };
type Audit = { id: string; ok: boolean; label: string; fix: string }[];
const hello = () => {
  const h = new Date().getHours();
  return h < 5 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
};
const DOC_HUE: Record<string, Hue> = { empty: 'muted', draft: 'warning', review: 'info', done: 'success' };
/** evo: görev halkasıyla aynı ilerleme dili; dataviz validate_palette ile ölçüldü (sarı-yeşil ve mavi-mor karışıyordu) */
const DOC_HUE_EVO: Record<string, Hue> = { empty: 'muted', draft: 'primary', review: 'teal', done: 'success' };
type Act = {
  key: string;
  icon: React.ElementType;
  tone: Tone;
  title: string;
  meta: string;
  cta: string;
  onClick: () => void;
  data?: Record<string, string>;
};
const MS_TONES: ('primary' | 'success' | 'warning' | 'danger')[] = ['primary', 'success', 'warning', 'primary'];

export function OverviewView() {
  const { me, isSystem: isAdmin, go, update } = useApp();
  const [tasks, setTasks] = useState<Board | null>(null);
  const [doc, setDoc] = useState<Gdd | null>(null);
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const { evo } = useMotionPrefs();
  // Yeni tasarım: "Bu hafta" kartı zildeki proje akışını paylaşır (kapalıyken istek yok)
  const feed = useActivity(evo && !!me.project);

  useEffect(() => {
    // Görmeye yetkisi olmayan modülün verisi istenmez; örnek veri de gösterilmez (boş kalır)
    if (can(me, 'tasks', 'view'))
      api<{ data: unknown; title: string }>('doc_load', { query: { doc: 2 } })
        .then(r => setTasks(tasksClean(r.data) || tasksTemplate()))
        .catch(() => setTasks(tasksTemplate()));
    else setTasks({ v: 1, title: '', milestones: [], tasks: [] });
    if (can(me, 'gdd', 'view'))
      api<{ data: unknown; title: string }>('doc_load', { query: { doc: 1 } })
        .then(r => setDoc(gddClean(r.data) || gddTemplate(r.title)))
        .catch(() => setDoc(gddTemplate()));
    else setDoc({ ...gddTemplate(), sections: [] });
    if (isAdmin) {
      api<{ logs: Log[] }>('logs')
        .then(r => setLogs(r.logs))
        .catch(() => setLogs([]));
      api<{ security: Audit }>('sys_info')
        .then(r => setAudit(r.security))
        .catch(() => setAudit(null));
    }
  }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = tasks;
  const cols = useMemo(
    () => ({
      todo: t?.tasks.filter(x => x.col === 'todo').length ?? 0,
      doing: t?.tasks.filter(x => x.col === 'doing').length ?? 0,
      done: t?.tasks.filter(x => x.col === 'done').length ?? 0,
    }),
    [t],
  );
  const total = cols.todo + cols.doing + cols.done,
    open = cols.todo + cols.doing;
  const w = t ? week(t) : null;
  const vel = useMemo(() => (t ? velocity(t, 8) : []), [t]);
  const days = useMemo(() => (logs ? logsByDay(logs, 14) : []), [logs]);
  const docPct = doc ? Math.round((doc.sections.reduce((a, s) => a + STATUS_SCORE[s.status], 0) / Math.max(1, doc.sections.length)) * 100) : 0;
  const docParts = STATUS.map(([k, label]) => ({
    label,
    value: doc ? doc.sections.filter(s => s.status === k).length : 0,
    color: (evo ? DOC_HUE_EVO : DOC_HUE)[k],
  }));
  const secOk = audit ? audit.filter(a => a.ok).length : [me.totp, me.passkeys > 0].filter(Boolean).length;
  const secAll = audit ? audit.length : 2;
  const secPct = Math.round((secOk / Math.max(1, secAll)) * 100);
  const upcoming = t
    ? t.tasks
        .filter(x => x.col !== 'done' && x.due)
        .sort((a, b) => a.due.localeCompare(b.due))
        .slice(0, 5)
    : [];
  const trend = w ? w.done.length - w.donePrev.length : 0;
  // Sıradaki kilometre taşı: bitmemiş ilk taş ve "ne zaman biter" tahmini
  const nextMs = t ? t.milestones.find(m => !msProgress(t, m.id).complete && msProgress(t, m.id).n > 0) : undefined;
  const nextP = t && nextMs ? msProgress(t, nextMs.id) : null,
    nextF = t && nextMs ? forecast(t, nextMs.id) : null;
  const shortDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

  // Yeni tasarım (evo): karşılama kartında sayı kutucukları yerine sıradaki işler
  const openProgress = () => {
    try {
      localStorage.setItem('moganbox-tasks-view', 'progress');
    } catch {
      /* yok */
    }
    go('gorevler');
  };
  const actions: Act[] = [];
  if (evo && t && doc && w) {
    if (w.late.length)
      actions.push({
        key: 'late',
        icon: WarningCircle,
        tone: 'danger',
        title: `${w.late.length} görev gecikti`,
        meta: w.late[0].title || 'Adsız görev',
        cta: 'Gör',
        onClick: () => go('gorevler'),
      });
    if (nextMs && nextP)
      actions.push({
        key: 'ms',
        icon: FlagBanner,
        tone: 'pink',
        title: `Sıradaki taş: ${nextMs.title || 'Adsız'}`,
        meta:
          `${nextP.d}/${nextP.n} görev` +
          (nextF?.early
            ? ` · tahmin ${shortDay(nextF.early)}–${shortDay(nextF.late!)}${nextF.verdict === 'late' || nextF.verdict === 'risk' ? ' · gecikme riski' : ''}`
            : nextMs.due
              ? ` · hedef ${shortDay(nextMs.due)}`
              : ' · tarih yok'),
        cta: nextMs.due ? 'Aç' : 'Tarih ver',
        onClick: openProgress,
        data: { 'data-next-ms': '' },
      });
    const emptySec = doc.sections.filter(s => s.status === 'empty'),
      reviewSec = doc.sections.filter(s => s.status === 'review');
    if (emptySec.length)
      actions.push({
        key: 'doc',
        icon: PencilSimpleLine,
        tone: 'info',
        title: `${emptySec.length} boş bölüm`,
        meta: `Tasarım belgesi · sıradaki: ${emptySec[0].title || 'Adsız'}`,
        cta: 'Yaz',
        onClick: () => go('belge'),
      });
    else if (reviewSec.length)
      actions.push({
        key: 'doc',
        icon: FileText,
        tone: 'info',
        title: `${reviewSec.length} bölüm incelemede`,
        meta: `Tasarım belgesi · ${reviewSec[0].title || 'Adsız'}`,
        cta: 'İncele',
        onClick: () => go('belge'),
      });
    const soon = upcoming.find(x => {
      const d = daysUntil(x.due);
      return d >= 0 && d <= 7;
    });
    if (soon) {
      const d = daysUntil(soon.due);
      actions.push({
        key: 'soon',
        icon: CalendarCheck,
        tone: 'orange',
        title: soon.title || 'Adsız görev',
        meta: `Yaklaşan görev · ${d === 0 ? 'bugün' : d === 1 ? 'yarın' : fmtDay(soon.due)}`,
        cta: 'Aç',
        onClick: () => go('gorevler'),
      });
    }
  }
  const weekAgo = Date.now() - 7 * 86400_000;
  const recent = feed.items.filter(a => a.at && new Date(a.at).getTime() >= weekAgo).slice(0, 3);
  const velWeeks = vel.filter(v => v.biten + v.eklenen > 0).length;
  const velLow = evo && !!t && velWeeks < 2;
  // Yeni tasarım: her bilginin tek yeri var. Karşılama cümlesi sayı vermez (sayılar kartlarda ve halkalarda);
  // özet kartları halkaların göstermediği bilgileri taşır.
  const addNow = vel[vel.length - 1]?.eklenen ?? 0,
    addPrev = vel[vel.length - 2]?.eklenen ?? 0;
  const lastSec = doc?.sections
    .filter(s => s.updated && !Number.isNaN(Date.parse(s.updated)))
    .sort((a, b) => Date.parse(b.updated!) - Date.parse(a.updated!))[0];
  const evoStatus: { text: string; tone?: 'ok' | 'late' } | null =
    !t || !w
      ? null
      : !can(me, 'tasks', 'view')
        ? { text: 'Projedeki son durum aşağıda.' }
        : w.late.length
          ? { text: 'Tarihi geçen görevler var; önce onlara bakmak iyi olur.', tone: 'late' }
          : total === 0
            ? { text: 'Görev tahtası boş; ilk görevi ekleyerek başla.' }
            : { text: 'Geciken görev yok; işler zamanında ilerliyor.', tone: 'ok' };

  return (
    <Page>
      {/* Karşılama + görev dağılımı */}
      <div className="grid gap-6 lg:gap-2.5 xl:grid-cols-3">
        {evo ? (
          <EvoHero
            name={me.user}
            summary={
              !evoStatus ? null : (
                <span className="inline-flex items-center gap-2" data-status={evoStatus.tone}>
                  {evoStatus.tone && (
                    <span aria-hidden className={cn('size-2 shrink-0 rounded-full', evoStatus.tone === 'late' ? 'bg-destructive' : 'bg-success')} />
                  )}
                  {evoStatus.text}
                </span>
              )
            }
            actions={t && doc ? actions : null}
            go={go}
          />
        ) : (
          <div
            className="relative overflow-hidden rounded-[14px] bg-[#0A6FE0] p-6 text-white shadow-lift sm:p-8 lg:rounded-[10px] lg:p-5 xl:col-span-2"
            style={{
              backgroundImage:
                'radial-gradient(120% 90% at 0% 0%, #0A6FE0 0%, transparent 60%), radial-gradient(90% 120% at 100% 0%, #4F4CD8 0%, transparent 62%), radial-gradient(100% 110% at 100% 100%, #D92E52 0%, transparent 58%), radial-gradient(90% 90% at 0% 100%, #9A45CF 0%, transparent 60%)',
            }}
          >
            <div aria-hidden className="pointer-events-none absolute right-8 top-8 hidden text-white/20 sm:block lg:right-6 lg:top-5 lg:scale-75">
              <RocketLaunch size={120} weight="fill" />
            </div>
            <div className="relative grid h-full content-between gap-8 lg:gap-4">
              <div className="grid max-w-xl gap-5 lg:gap-3">
                <div className="grid gap-2">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-black/[.16] shadow-[inset_0_0_0_.5px_rgb(255_255_255/.35)] px-3 py-1.5 text-[12.5px] font-medium">
                    <Sparkle size={13} weight="fill" />
                    {me.project?.name ? `${me.project.name} · ${APP_NAME}` : APP_NAME}
                  </span>
                  <h1 className="text-[30px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[38px] lg:text-[26px]">
                    {hello()}, {me.user}
                  </h1>
                  <p className="text-[15px] leading-relaxed text-white lg:text-[13px]">
                    {!t ? (
                      'Durum yükleniyor…'
                    ) : (
                      <>
                        Bu hafta <b className="text-white">{w!.done.length}</b> görev bitti, <b className="text-white">{open}</b> görev açık.
                        {w!.late.length ? (
                          <>
                            {' '}
                            <b className="text-white">{w!.late.length}</b> görev gecikti.
                          </>
                        ) : (
                          ' Geciken görev yok.'
                        )}{' '}
                        Tasarım belgesi <b className="text-white">%{docPct}</b> hazır.
                      </>
                    )}
                  </p>
                  {nextMs && nextP && (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          localStorage.setItem('moganbox-tasks-view', 'progress');
                        } catch {
                          /* yok */
                        }
                        go('gorevler');
                      }}
                      data-next-ms
                      className="flex w-fit max-w-full items-center gap-2.5 rounded-full bg-black/[.16] shadow-[inset_0_0_0_.5px_rgb(255_255_255/.35)] py-1.5 pl-1.5 pr-4 text-left text-[13px] hover:bg-black/[.24]"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-black/25 text-[11.5px] font-bold tabular-nums">
                        %{nextP.ppct}
                      </span>
                      <span className="truncate">
                        Sıradaki taş: <b>{nextMs.title}</b>
                        {nextF?.early ? (
                          <>
                            {' '}
                            · tahmin {shortDay(nextF.early)}–{shortDay(nextF.late!)}
                            {nextF.verdict === 'late' || nextF.verdict === 'risk' ? ' · gecikme riski' : ''}
                          </>
                        ) : nextMs.due ? (
                          ` · hedef ${shortDay(nextMs.due)}`
                        ) : (
                          ''
                        )}
                      </span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    size="lg"
                    className="bg-white text-black shadow-[0_1px_2px_rgb(0_0_0/.2)] hover:bg-white/90 hover:text-black"
                    onClick={() => go('gorevler')}
                  >
                    <Kanban size={16} weight="duotone" />
                    Görev tahtası
                  </Button>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="bg-black/[.16] shadow-[inset_0_0_0_.5px_rgb(255_255_255/.35)] text-white hover:bg-black/[.24] hover:text-white"
                    onClick={() => go('belge')}
                  >
                    <FileText size={16} weight="duotone" />
                    Tasarım belgesi
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ['Toplam görev', total],
                    ['Yapılıyor', cols.doing],
                    ['Kilometre taşı', t?.milestones.length ?? 0],
                    ['Belge bölümü', doc?.sections.length ?? 0],
                  ] as const
                ).map(([l, v]) => (
                  <div
                    key={l}
                    className="rounded-[10px] bg-black/[.16] shadow-[inset_0_0_0_.5px_rgb(255_255_255/.35)] px-4 py-3 lg:rounded-[8px] lg:px-3 lg:py-2"
                  >
                    <div className="text-xl font-semibold leading-none tabular-nums lg:text-[17px]">{t && doc ? v : '–'}</div>
                    <div className="mt-1.5 text-[12.5px] text-white">{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <Card>
          <CardHeader title="Görev dağılımı" sub="Tahtadaki bütün görevler" />
          <CardBody className="flex flex-wrap items-center justify-center gap-6">
            {!t ? (
              <Skeleton className="size-[168px] rounded-full" />
            ) : (
              <Donut
                size={168}
                sub="görev"
                data={[
                  // evo: başlanmamış iş nötr gri, süren mavi, biten yeşil (dataviz validate_palette: sarı-yeşil renk körlüğünde karışıyordu)
                  { label: 'Yapılacak', value: cols.todo, color: evo ? 'muted' : 'primary' },
                  { label: 'Yapılıyor', value: cols.doing, color: evo ? 'primary' : 'warning' },
                  { label: 'Bitti', value: cols.done, color: 'success' },
                ]}
              />
            )}
            <ul className="grid gap-3 text-[13px]">
              {(
                [
                  ['Yapılacak', cols.todo, 'bg-primary', 'muted'],
                  ['Yapılıyor', cols.doing, 'bg-warning', 'primary'],
                  ['Bitti', cols.done, 'bg-success', 'success'],
                ] as const
              ).map(([l, v, c, hue]) => (
                <li key={l} className="flex items-center gap-2.5">
                  <span className={cn('size-2.5 rounded-[3px]', !evo && c)} style={evo ? { background: C[hue] } : undefined} />
                  <span className="w-20 text-muted-foreground">{l}</span>
                  <b className="tabular-nums">{v}</b>
                  <span className="text-xs text-muted-foreground">%{total ? Math.round((v / total) * 100) : 0}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      {/* Özet kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:gap-2.5 xl:grid-cols-4">
        {evo ? (
          <>
            <WeekSummary
              loading={!t || !doc}
              added={addNow}
              done={w?.done.length ?? 0}
              addedPrev={addPrev}
              donePrev={w?.donePrev.length ?? 0}
              spark={velWeeks >= 2 ? vel.map(v => v.biten) : null}
              lastSec={lastSec ? { title: lastSec.title || 'Adsız bölüm', when: ago(new Date(lastSec.updated!)), status: statusLabel(lastSec.status) } : null}
              go={go}
            />
            <WeekCard items={recent} enabled={!!me.project} go={go} />
          </>
        ) : (
          <>
            <Kpi
              icon={Kanban}
              tone="orange"
              label="Açık görev"
              loading={!t}
              value={open}
              onClick={() => go('gorevler')}
              badge={w && w.late.length > 0 ? <Badge tone="danger">{w.late.length} gecikti</Badge> : <Badge tone="success">Gecikme yok</Badge>}
              foot={<Spark data={vel.map(v => v.eklenen)} color="orange" />}
              sub="Haftalık eklenen görev"
            />
            <Kpi
              icon={CheckCircle}
              tone="success"
              label="Bu hafta biten"
              loading={!t}
              value={w?.done.length ?? 0}
              onClick={() => go('gorevler')}
              badge={
                trend !== 0 ? (
                  <Badge tone={trend > 0 ? 'success' : 'muted'}>
                    {trend > 0 ? '▲' : '▼'} {Math.abs(trend)}
                  </Badge>
                ) : (
                  <Badge tone="muted">aynı</Badge>
                )
              }
              foot={<Spark data={vel.map(v => v.biten)} color="success" />}
              sub={`Geçen hafta ${w?.donePrev.length ?? 0}`}
            />
            <Kpi
              icon={FileText}
              tone="info"
              label="Tasarım belgesi"
              loading={!doc}
              value={`%${docPct}`}
              onClick={() => go('belge')}
              badge={<Badge tone="info">{doc ? `${docParts[3].value}/${doc.sections.length} bölüm` : '…'}</Badge>}
              foot={
                <div className="flex h-11 items-end">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                    {docParts
                      .filter(p => p.color !== 'muted' && p.value > 0)
                      .map(p => (
                        <span
                          key={p.label}
                          title={`${p.label}: ${p.value}`}
                          style={{ width: `${(p.value / Math.max(1, doc?.sections.length ?? 1)) * 100}%` }}
                          className={cn(p.color === 'success' ? 'bg-success' : p.color === 'info' ? 'bg-info' : 'bg-warning')}
                        />
                      ))}
                  </div>
                </div>
              }
              sub="Tamam · incelemede · taslak"
            />
            <Kpi
              icon={HardDrives}
              tone={update?.newer ? 'pink' : 'teal'}
              label="Panel sürümü"
              value={`v${SERVER_VERSION}`}
              onClick={() => go(isAdmin ? 'sistem' : 'yol-haritasi')}
              badge={
                update?.newer ? (
                  <Badge tone="success" dot>
                    v{update.latest} hazır
                  </Badge>
                ) : (
                  <Badge tone="muted">{update ? 'Güncel' : APP_NAME}</Badge>
                )
              }
              foot={isAdmin ? <Spark data={days.map(d => d.toplam)} color="teal" /> : <div className="h-11" />}
              sub={isAdmin ? 'Paneldeki günlük etkinlik' : 'Yol haritasına bak'}
            />
          </>
        )}
      </div>

      {/* Grafikler */}
      <div className="grid gap-6 lg:gap-2.5 xl:grid-cols-3">
        {velLow && t ? (
          /* Yeni tasarım: hız grafiği için veri azken yuva boş kalmaz; kilometre taşları buraya çıkar, altta tek satır not */
          <Card className="xl:col-span-2" data-vel-low>
            <MilestonesHeader go={go} />
            <MilestonesBody t={t} />
            <CardBody>
              <p className="flex items-center gap-2 rounded-[8px] bg-foreground/[.045] px-3 py-2 text-[12.5px] text-muted-foreground dark:bg-white/[.06]">
                <ChartLineUp size={14} weight="bold" className="shrink-0" aria-hidden />
                Haftalık hız grafiği, iki haftalık veri olunca burada görünür.
              </p>
            </CardBody>
          </Card>
        ) : (
          <Card className="xl:col-span-2">
            <CardHeader title="Haftalık hız" sub="Son 8 haftada eklenen ve biten görevler" icon={ChartLineUp} tone="success">
              <Legend
                series={[
                  { label: 'Biten', color: 'success' },
                  { label: 'Eklenen', color: 'primary' },
                ]}
              />
            </CardHeader>
            <CardBody>
              {!t ? (
                <Skeleton className="h-[240px]" />
              ) : (
                <Bars
                  data={vel}
                  x="hafta"
                  series={[
                    { key: 'biten', label: 'Biten', color: 'success' },
                    { key: 'eklenen', label: 'Eklenen', color: 'primary' },
                  ]}
                />
              )}
            </CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title="Belge durumu" sub={doc?.title || 'Tasarım belgesi'} icon={ChartPieSlice} tone="info" />
          <CardBody className="grid justify-items-center gap-5">
            {!doc ? (
              <Skeleton className="size-[168px] rounded-full" />
            ) : evo ? (
              /* Yeni tasarım: halka bölüm sayısını gösterir; ortadaki sayı da aynı ölçüden (tamamlanan bölüm / tüm bölümler) */
              <Donut size={168} data={docParts} center={`${docParts[3].value}/${doc.sections.length}`} sub="bölüm tamam" />
            ) : (
              <Donut size={168} data={docParts} center={`%${docPct}`} sub="hazır" />
            )}
            <Legend series={docParts.map(p => ({ ...p, value: p.value }))} className="justify-center" />
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:gap-2.5 xl:grid-cols-3">
        {isAdmin && (
          <Card className="xl:col-span-2">
            <CardHeader title="Panel etkinliği" sub="Son 14 gün (en son 100 olaydan)" icon={TrendUp} tone="teal">
              <Legend
                line={evo}
                series={[
                  { label: 'Giriş', color: 'primary' },
                  { label: 'Değişiklik', color: 'teal' },
                  { label: 'Uyarı', color: 'danger' },
                ]}
              />
            </CardHeader>
            <CardBody>
              {!logs ? (
                <Skeleton className="h-[240px]" />
              ) : (
                <AreaTrend
                  data={days}
                  x="gun"
                  series={[
                    { key: 'giris', label: 'Giriş', color: 'primary' },
                    { key: 'degisiklik', label: 'Değişiklik', color: 'teal' },
                    { key: 'uyari', label: 'Uyarı', color: 'danger' },
                  ]}
                />
              )}
            </CardBody>
          </Card>
        )}
        <Card className={cn(!isAdmin && 'xl:col-span-3')}>
          <CardHeader title="Güvenlik" sub={isAdmin ? 'Sunucu ve hesap denetimi' : 'Hesabının korunması'} icon={ShieldCheck} tone="success">
            <Button variant="ghost" size="sm" onClick={() => go(isAdmin ? 'sistem' : 'hesap')}>
              Ayrıntı
              <ArrowRight />
            </Button>
          </CardHeader>
          <CardBody className="grid justify-items-center gap-4">
            {isAdmin && !audit ? (
              <Skeleton className="h-[100px] w-40" />
            ) : (
              <Gauge value={secPct} color={secPct === 100 ? 'success' : secPct >= 70 ? 'warning' : 'danger'} label={`${secOk}/${secAll} denetim tamam`} />
            )}
            <ul className="grid w-full gap-2 text-[13px]">
              {[
                ['İki adımlı doğrulama', me.totp],
                ['Geçiş anahtarı', me.passkeys > 0],
              ].map(([l, ok]) => (
                <li key={l as string} className="flex items-center justify-between rounded-[10px] bg-foreground/[.045] px-4 py-2.5 dark:bg-white/[.06]">
                  <span>{l}</span>
                  {ok ? (
                    <Badge tone="success" dot>
                      Açık
                    </Badge>
                  ) : (
                    <Badge tone="warning" dot>
                      Kapalı
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:gap-2.5 xl:grid-cols-3">
        {/* Kilometre taşları (yeni tasarımda hız verisi azken yukarıdaki yuvada) */}
        {!velLow && (
          <Card className="xl:col-span-2">
            <MilestonesHeader go={go} />
            <MilestonesBody t={t} />
          </Card>
        )}

        {/* Yaklaşan görevler + son etkinlik */}
        <Card className={cn(velLow && 'xl:col-span-3')}>
          <CardHeader
            title={isAdmin ? 'Son etkinlik' : 'Yaklaşan görevler'}
            sub={isAdmin ? 'Paneldeki son olaylar' : 'Tarihi olan açık işler'}
            icon={isAdmin ? Lightning : CalendarCheck}
            tone="orange"
          >
            {isAdmin && (
              <Button variant="ghost" size="sm" onClick={() => go('kayitlar')}>
                Tümü
                <ArrowRight />
              </Button>
            )}
          </CardHeader>
          {isAdmin ? (
            <CardBody>
              {!logs ? (
                <div className="grid gap-4">
                  {[0, 1, 2, 3].map(i => (
                    <Skeleton key={i} className="h-8" />
                  ))}
                </div>
              ) : logs.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Henüz kayıt yok.</p>
              ) : (
                <ol className="relative grid gap-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
                  {logs.slice(0, 6).map((l, i) => {
                    const [label, tone] = logLabel(l.event);
                    return (
                      <li key={i} className="relative flex gap-3.5">
                        <span
                          className={cn(
                            'relative mt-1 size-[15px] shrink-0 rounded-full border-[3px] border-card ring-1 ring-border',
                            tone === 'success' ? 'bg-success' : tone === 'danger' ? 'bg-destructive' : tone === 'info' ? 'bg-primary' : 'bg-teal',
                          )}
                        />
                        <div className="grid min-w-0 gap-0.5">
                          <span className="text-[13px] font-medium">{label}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {l.username || 'bilinmeyen'} · {ago(sqlDate(l.created_at))}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardBody>
          ) : !t ? (
            <CardBody className="grid gap-3">
              {[0, 1, 2].map(i => (
                <Skeleton key={i} className="h-8" />
              ))}
            </CardBody>
          ) : upcoming.length === 0 ? (
            <Empty icon={CalendarCheck} title="Tarihli görev yok">
              Görevlere tarih verirsen burada sıralanır.
            </Empty>
          ) : (
            <ul className="divide-y">
              {upcoming.map(x => {
                const d = daysUntil(x.due);
                return (
                  <li key={x.id} className="flex items-center gap-3 px-5 py-3 lg:px-6">
                    <span className={cn('size-2 shrink-0 rounded-full', x.col === 'doing' ? 'bg-warning' : 'bg-primary')} />
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{x.title || 'Adsız görev'}</span>
                    <Badge tone={d < 0 ? 'danger' : d <= 2 ? 'warning' : 'muted'}>
                      {d < 0 ? `${-d} gün geçti` : d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : fmtDay(x.due)}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}

function Kpi({
  icon,
  tone,
  label,
  value,
  sub,
  badge,
  foot,
  loading,
  onClick,
}: {
  icon: React.ElementType;
  tone: Tone;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  foot?: React.ReactNode;
  loading?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-card group grid gap-3 overflow-hidden p-5 text-left transition-transform duration-300 ease-[cubic-bezier(.3,1.3,.45,1)] hover:-translate-y-0.5 active:scale-[.97] lg:gap-2 lg:p-3.5 lg:hover:translate-y-0"
    >
      <div className="flex items-start justify-between gap-2">
        <IconTile icon={icon} tone={tone} className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />
        {badge}
      </div>
      <div className="grid gap-1">
        {loading ? (
          <Skeleton className="h-8 w-20" />
        ) : (
          <span className="text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums lg:text-[22px] lg:font-semibold">{value}</span>
        )}
        <span className="text-[13px] font-medium text-secondary-foreground">{label}</span>
      </div>
      <div className="-mx-5 -mb-5 grid gap-1 px-5 pb-4 lg:-mx-3.5 lg:-mb-3.5 lg:px-3.5 lg:pb-3">
        {foot}
        {sub && <span className="text-[11.5px] text-muted-foreground">{sub}</span>}
      </div>
    </button>
  );
}

/** Yeni tasarım (evo): sakin, birincil renge boyanmış karşılama kartı; sayı kutucukları yerine sıradaki işler. */
function EvoHero({ name, summary, actions, go }: { name: string; summary: React.ReactNode; actions: Act[] | null; go: (r: Route) => void }) {
  return (
    <section
      aria-label="Karşılama"
      className="ui-card relative grid content-start gap-5 overflow-hidden rounded-[14px] p-6 sm:p-8 lg:gap-3.5 lg:rounded-[10px] lg:p-5 xl:col-span-2"
      style={{
        backgroundImage:
          'radial-gradient(90% 140% at 0% 0%, hsl(var(--primary) / .13) 0%, transparent 62%), linear-gradient(hsl(var(--primary) / .05), hsl(var(--primary) / .05))',
      }}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 gap-1.5">
          <h1 className="text-[30px] font-bold leading-[1.08] tracking-[-0.03em] text-foreground sm:text-[38px] lg:text-[26px]">
            {hello()}, {name}
          </h1>
          <p className="text-[15px] leading-relaxed text-secondary-foreground lg:text-[13px]">{summary ?? 'Durum yükleniyor…'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" onClick={() => go('gorevler')}>
            <Kanban size={16} weight="duotone" />
            Görev tahtası
          </Button>
          <Button variant="secondary" size="lg" onClick={() => go('belge')}>
            <FileText size={16} weight="duotone" />
            Tasarım belgesi
          </Button>
        </div>
      </div>
      <div className="grid gap-1.5">
        <h2 className="text-[12.5px] font-semibold text-secondary-foreground">Sıradaki işler</h2>
        {!actions ? (
          <div className="grid gap-1.5">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : actions.length === 0 ? (
          <p className="py-3 text-[13px] text-muted-foreground">Şimdilik bekleyen bir iş yok.</p>
        ) : (
          <ul className="grid divide-y divide-primary/[.12] overflow-hidden rounded-[10px] bg-[hsl(var(--card)/.7)] shadow-[inset_0_0_0_.5px_hsl(var(--primary)/.18)] dark:bg-white/[.04] lg:rounded-[8px]">
            {actions.slice(0, 4).map(a => (
              <li key={a.key}>
                <button
                  type="button"
                  onClick={a.onClick}
                  {...a.data}
                  className="group flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 hover:bg-primary/[.07] focus-visible:bg-primary/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 active:bg-primary/[.11] lg:px-3 lg:py-2"
                >
                  {a.tone === 'danger' ? (
                    <IconTile icon={a.icon} tone="danger" size="sm" className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />
                  ) : (
                    <PlainTile icon={a.icon} size="sm" className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />
                  )}
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-[13px] font-medium text-foreground">{a.title}</span>
                    <span className="truncate text-[12.5px] text-muted-foreground">{a.meta}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-accent-foreground">
                    {a.cta}
                    <CaretRight size={14} weight="bold" className="transition-transform duration-150 group-hover:translate-x-0.5" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Yeni tasarım (evo): üç sayı kartı yerine tek satırlık "Bu hafta" özeti; büyük sayı ve sıfırdan yükselen çizgi yok. */
function WeekSummary({
  loading,
  added,
  done,
  addedPrev,
  donePrev,
  spark,
  lastSec,
  go,
}: {
  loading: boolean;
  added: number;
  done: number;
  addedPrev: number;
  donePrev: number;
  /** En az iki haftalık veri varsa biten görevlerin haftalık çizgisi; yoksa çizilmez */
  spark: number[] | null;
  lastSec: { title: string; when: string; status: string } | null;
  go: (r: Route) => void;
}) {
  return (
    <section
      aria-label="Bu hafta"
      className="ui-card grid content-start gap-3 overflow-hidden p-5 sm:col-span-2 lg:gap-2 lg:p-3.5 xl:col-span-3"
      data-week-summary
    >
      <div className="flex items-center gap-2.5">
        <PlainTile icon={CalendarCheck} className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />
        <h3 className="text-[13px] font-medium text-secondary-foreground">Bu hafta</h3>
      </div>
      {loading ? (
        <div className="grid gap-1.5">
          <Skeleton className="h-5 w-72 max-w-full" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 gap-1.5">
            <button
              type="button"
              onClick={() => go('gorevler')}
              className="w-fit rounded-[6px] text-left text-[15px] leading-snug text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 lg:text-[13px]"
            >
              <b className="font-semibold tabular-nums">{added}</b> görev eklendi · <b className="font-semibold tabular-nums">{done}</b> bitti
              <span className="text-muted-foreground">
                {' '}
                · geçen hafta {addedPrev} eklendi, {donePrev} bitti
              </span>
            </button>
            <button
              type="button"
              onClick={() => go('belge')}
              className="w-fit rounded-[6px] text-left text-[12.5px] text-muted-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {lastSec ? (
                <>
                  Son düzenlenen bölüm: <span className="font-medium text-secondary-foreground">{lastSec.title}</span> · {lastSec.when} · {lastSec.status}
                </>
              ) : (
                'Tasarım belgesinde henüz düzenlenmiş bölüm yok.'
              )}
            </button>
          </div>
          {spark && (
            <div className="grid w-40 gap-0.5" title="Son 8 haftada biten görevler">
              <Spark data={spark} color="muted" height={28} />
              <span className="text-[11.5px] text-muted-foreground">Son 8 haftada biten</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Yeni tasarım (evo): panel sürümü yerine projede bu hafta olanlar (zil akışından son 3 olay). */
function WeekCard({ items, enabled, go }: { items: Activity[]; enabled: boolean; go: (r: Route) => void }) {
  return (
    <div className="ui-card grid content-start gap-3 overflow-hidden p-5 lg:gap-2 lg:p-3.5">
      <div className="flex items-start justify-between gap-2">
        <PlainTile icon={Pulse} className="lg:size-7 lg:rounded-[7px] lg:[&_svg]:size-4" />
        {items.some(a => a.unread) && <Badge tone="primary">{items.filter(a => a.unread).length} yeni</Badge>}
      </div>
      <h3 className="text-[13px] font-medium text-secondary-foreground">Son olaylar</h3>
      {!enabled || items.length === 0 ? (
        <p className="text-[12.5px] leading-snug text-muted-foreground">Bu hafta projede değişiklik yok. Ekipten biri bir şey değiştirince burada görünür.</p>
      ) : (
        <ul className="-mx-2 grid lg:-mx-1.5">
          {items.map(a => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => go(routeOf(a.module))}
                className="grid w-full gap-0.5 rounded-[8px] px-2 py-1.5 text-left transition-colors duration-150 hover:bg-foreground/[.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:hover:bg-white/[.07] lg:px-1.5 lg:py-1"
              >
                <span className={cn('line-clamp-2 text-[12.5px] leading-snug', a.unread ? 'font-medium text-foreground' : 'text-secondary-foreground')}>
                  {sentence(a)}
                </span>
                {a.at && <span className="text-[11.5px] text-muted-foreground">{ago(new Date(a.at))}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Kilometre taşları kartının başlığı ve gövdesi (eski tasarımda alt sırada, yeni tasarımda hız verisi azken hız yuvasında). */
function MilestonesHeader({ go }: { go: (r: Route) => void }) {
  return (
    <CardHeader title="Kilometre taşları" sub="Her hedefin ne kadar hazır olduğu" icon={FlagBanner} tone="pink">
      <Button variant="ghost" size="sm" onClick={() => go('gorevler')}>
        Tümü
        <ArrowRight />
      </Button>
    </CardHeader>
  );
}

function MilestonesBody({ t }: { t: Board | null }) {
  return (
    <>
      {!t ? (
        <CardBody className="grid gap-4">
          {[0, 1, 2].map(i => (
            <Skeleton key={i} className="h-10" />
          ))}
        </CardBody>
      ) : t.milestones.length === 0 ? (
        <Empty icon={FlagBanner} title="Henüz kilometre taşı yok">
          Görev tahtasında prototip, beta gibi hedefler ekle.
        </Empty>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Kilometre taşları tablosu">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Hedef</th>
                <th className="w-[38%]">İlerleme</th>
                <th>Görev</th>
                <th className="text-right">Tarih</th>
              </tr>
            </thead>
            <tbody>
              {t.milestones.map((m, i) => {
                const p = msProgress(t, m.id),
                  d = m.due ? daysUntil(m.due) : null;
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <IconTile icon={FlagBanner} size="sm" tone={(['primary', 'pink', 'orange', 'teal', 'info'] as Tone[])[i % 5]} />
                        <b className="font-medium text-foreground">{m.title || 'Adsız'}</b>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-3">
                        <Progress value={p.pct} tone={p.n && p.d === p.n ? 'success' : MS_TONES[i % 4]} />
                        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">%{p.pct}</span>
                      </div>
                    </td>
                    <td className="tabular-nums">
                      {p.d}/{p.n}
                    </td>
                    <td className="text-right">
                      {m.due ? (
                        <Badge tone={d! < 0 && p.d < p.n ? 'danger' : d! <= 7 ? 'warning' : 'muted'}>
                          {fmtDay(m.due)}
                          {d! >= 0 ? ` · ${d === 0 ? 'bugün' : d + ' gün'}` : ''}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Yeni tasarım (evo): yalnız durum renginin kaldığı nötr ikon kutusu. */
function PlainTile({ icon: Icon, size = 'md', className }: { icon: React.ElementType; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center bg-foreground/[.06] text-secondary-foreground',
        size === 'sm' ? 'size-8 rounded-[9px]' : 'size-10 rounded-[11px]',
        className,
      )}
    >
      <Icon size={size === 'sm' ? 18 : 22} weight="fill" />
    </span>
  );
}

import { useState } from 'react';
import { Check, CheckCircle2, ChevronRight, Circle, Map, Rocket } from 'lucide-react';
import ROADMAP from '../../../src/roadmap.json';
import { SERVER_VERSION } from '@/lib/api';
import { FilePdf } from '@phosphor-icons/react';
import { useApp } from '@/lib/app';
import { useMotionPrefs } from '@/lib/motion';
import { pdfToast } from '@/lib/pdf';
import { roadmapPdf } from '@/lib/exports';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Page, PageHeader } from '@/components/layout';
import { Badge, Card, CardBody, Progress, Segmented } from '@/components/ui/misc';

type Ver = { v: string; name: string; current?: boolean; next?: boolean; items: [string, number][] };
const ALL = ROADMAP as unknown as Ver[];

export function RoadmapView() {
  const { me } = useApp();
  const { evo } = useMotionPrefs();
  const [f, setF] = useState<'all' | 'plan' | 'done'>('all');
  const items = ALL.flatMap(v => v.items),
    done = items.filter(i => i[1]).length;
  const list = ALL.filter(v => {
    const full = v.items.every(i => i[1]);
    return f === 'all' || (f === 'done' ? full : !full);
  });
  return (
    <Page>
      <PageHeader title="Yol haritası" desc="Panelin bugüne kadar kazandıkları ve sırada olanlar.">
        <Segmented
          value={f}
          onChange={setF}
          options={[
            ['all', 'Tümü'],
            ['plan', 'Planlanan'],
            ['done', 'Tamamlanan'],
          ]}
        />
        <Button variant="outline" onClick={() => pdfToast(() => roadmapPdf(list, SERVER_VERSION, me.user))}>
          <FilePdf />
          PDF
        </Button>
      </PageHeader>
      <Card>
        <CardBody className="flex flex-wrap items-center gap-5">
          <span className="grid size-12 place-items-center rounded-[8px] bg-accent text-primary">
            <Rocket className="size-6" />
          </span>
          <div className="grid min-w-[200px] flex-1 gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <b className="text-base font-semibold">Sürüm {SERVER_VERSION}</b>
              <span className="text-[13px] tabular-nums text-muted-foreground">
                {done}/{items.length} özellik hazır
              </span>
            </div>
            <Progress value={(done / items.length) * 100} />
          </div>
        </CardBody>
      </Card>
      {evo ? (
        <EvoTimeline list={list} />
      ) : (
        <ol className="relative grid gap-5 pl-8 before:absolute before:bottom-4 before:left-[11px] before:top-4 before:w-0.5 before:bg-border">
          {list.map(v => {
            const ok = v.items.filter(i => i[1]).length,
              full = ok === v.items.length;
            return (
              <li key={v.v} className="relative">
                <span
                  className={cn(
                    'absolute -left-8 top-5 grid size-6 place-items-center rounded-full border-2 bg-card',
                    v.current
                      ? 'border-primary text-primary'
                      : full
                        ? 'border-success text-success'
                        : v.next
                          ? 'border-info text-info'
                          : 'border-border text-muted-foreground',
                  )}
                >
                  {full ? <CheckCircle2 className="size-3.5" /> : <Circle className="size-2.5 fill-current" />}
                </span>
                <Card className={cn(v.current && 'outline outline-2 -outline-offset-2 outline-primary/60')}>
                  <div className="ui-card-header">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="rounded-full bg-foreground/[.07] px-2.5 py-1 font-mono text-xs font-semibold dark:bg-white/[.1]">{v.v}</span>
                      <h3 className="ui-card-title truncate">{v.name}</h3>
                    </div>
                    {v.current ? (
                      <Badge tone="primary">Bu sürüm</Badge>
                    ) : full ? (
                      <Badge tone="success">Tamamlandı</Badge>
                    ) : v.next ? (
                      <Badge tone="info" dot>
                        Sıradaki
                      </Badge>
                    ) : (
                      <Badge tone="muted">Planlandı</Badge>
                    )}
                  </div>
                  <ul className="grid gap-2 px-5 py-4 sm:grid-cols-2 lg:px-6">
                    {v.items.map(([t, d]) => (
                      <li key={t} className="flex gap-2.5 text-[13px]">
                        {d ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
                        )}
                        <span className={cn(!d && 'text-muted-foreground')}>{t}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </li>
            );
          })}
        </ol>
      )}
      {list.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Map className="size-4" />
          Bu filtrede sürüm yok.
        </p>
      )}
    </Page>
  );
}

/* ---------------- Yeni tasarım (evo) ---------------- */
/**
 * Geçmiş sürümler tek satıra iner (sürüm, ad, madde sayısı) ve tıklanınca açılır; bu sürüm açık kalır,
 * planlananlar maddeleriyle görünür. Onay işaretleri yalnızca açılan içerikte ve sessiz tonda.
 */
type Kind = 'current' | 'past' | 'next' | 'plan';
const kindOf = (v: Ver): Kind => (v.current ? 'current' : v.next ? 'next' : v.items.every(i => i[1]) ? 'past' : 'plan');

function EvoTimeline({ list }: { list: Ver[] }) {
  // Art arda gelen geçmiş sürümler tek kartta satır satır toplanır
  const groups: (Ver | Ver[])[] = [];
  for (const v of list) {
    const last = groups[groups.length - 1];
    if (kindOf(v) === 'past') {
      if (Array.isArray(last)) last.push(v);
      else groups.push([v]);
    } else groups.push(v);
  }
  return (
    <div className="grid gap-2.5">
      {groups.map(g =>
        Array.isArray(g) ? (
          <Card key={g[0].v} className="overflow-hidden">
            <ul className="divide-y divide-foreground/[.06]">
              {g.map(v => (
                <PastRow key={v.v} v={v} />
              ))}
            </ul>
          </Card>
        ) : (
          <OpenRelease key={g.v} v={g} />
        ),
      )}
    </div>
  );
}

function VersionTag({ v }: { v: string }) {
  return (
    <span className="shrink-0 rounded-full bg-foreground/[.07] px-2 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums evodark:bg-white/[.1]">{v}</span>
  );
}

function Items({ items }: { items: [string, number][] }) {
  return (
    <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
      {items.map(([t, d]) => (
        <li key={t} className="flex gap-2.5 text-[13px]">
          {d ? (
            <Check aria-hidden className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" strokeWidth={2.5} />
          ) : (
            <Circle aria-hidden className="mt-[3px] size-3.5 shrink-0 text-muted-foreground/60" />
          )}
          <span className={cn(d ? 'text-secondary-foreground' : 'text-foreground')}>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function PastRow({ v }: { v: Ver }) {
  const [open, setOpen] = useState(false);
  const id = `rm-${v.v.replace(/\W/g, '-')}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-foreground/[.035] focus-visible:bg-foreground/[.035] focus-visible:outline-none"
      >
        <ChevronRight
          aria-hidden
          className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-[var(--dur-tip)] ease-[var(--ease-out)]', open && 'rotate-90')}
        />
        <VersionTag v={v.v} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{v.name}</span>
        <span className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{v.items.length} madde</span>
      </button>
      {open && (
        <div id={id} className="px-4 pb-3.5 pl-[46px] pt-1">
          <Items items={v.items} />
        </div>
      )}
    </li>
  );
}

function OpenRelease({ v }: { v: Ver }) {
  const kind = kindOf(v);
  const ok = v.items.filter(i => i[1]).length;
  return (
    <Card className={cn(kind === 'current' && 'outline outline-2 -outline-offset-2 outline-primary/60')}>
      <div className="ui-card-header">
        <div className="flex min-w-0 items-center gap-3">
          <VersionTag v={v.v} />
          <h3 className="ui-card-title truncate evo:text-[15px] evo:tracking-[-0.015em]">{v.name}</h3>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {kind !== 'current' && ok > 0 && (
            <span className="text-[12.5px] tabular-nums text-muted-foreground">
              {ok}/{v.items.length}
            </span>
          )}
          {kind === 'current' ? (
            <Badge tone="primary">Bu sürüm</Badge>
          ) : kind === 'next' ? (
            <Badge tone="info" dot>
              Sıradaki
            </Badge>
          ) : (
            <Badge tone="muted">Planlandı</Badge>
          )}
        </div>
      </div>
      <div className="px-5 py-4 lg:px-6">
        <Items items={v.items} />
      </div>
    </Card>
  );
}

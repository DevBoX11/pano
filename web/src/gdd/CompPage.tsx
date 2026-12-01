import { Fragment, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowSquareOut,
  ArrowsClockwise,
  Clock,
  Gavel,
  GameController,
  MagnifyingGlass,
  Newspaper,
  Quotes,
  Robot,
  Stop,
  ThumbsDown,
  ThumbsUp,
  Lightbulb,
  Warning,
  Download,
} from '@phosphor-icons/react';
import { DOSSIER_STEPS, type Comp, type Dossier, type Gdd } from '@/lib/gdd';
import { cn, todayIso, uid } from '@/lib/utils';
import { useApp } from '@/lib/app';
import { pdfToast, savePdf } from '@/lib/pdf';
import { Button } from '@/components/ui/button';
import { Badge, Card, Note, Skeleton } from '@/components/ui/misc';
import type { Up } from './FeatureCard';
import { list, obj, research, str, type Progress } from './research';

const hltb = (name: string) => `https://howlongtobeat.com/?q=${encodeURIComponent(name)}`;

/** Benzer oyunun dosya sayfası: künye, mekanikler, oyuncu görüşleri, editör yorumu, oyunumuz için dersler, kaynaklar. */
export function CompPage({ g, c, up, readOnly, onBack, autoStart }: { g: Gdd; c: Comp; up: Up; readOnly: boolean; onBack: () => void; autoStart?: boolean }) {
  const { me, isAdmin, go } = useApp();
  const [prog, setProg] = useState<Progress | null>(null);
  const [err, setErr] = useState('');
  const stop = useRef({ stop: false });
  const d = c.dossier;
  const save = (dz: Dossier) =>
    up(x => {
      const k = x.comps?.find(y => y.id === c.id);
      if (k) k.dossier = dz;
    }, c.id);
  const run = async (redo = false) => {
    if (!c.name.trim()) {
      toast.error('Önce oyunun adını yaz.');
      return;
    }
    setErr('');
    stop.current = { stop: false };
    try {
      await research(c.name.trim(), g, c.dossier, save, setProg, stop.current, redo);
      toast.success(`${c.name} araştırması tamam.`);
    } catch (e: any) {
      setProg(null);
      if (e?.message !== 'auth') setErr(e?.message || 'Araştırma durdu.');
    }
  };
  useEffect(() => {
    if (autoStart && !readOnly) run();
  }, []); // eslint-disable-line
  const done = DOSSIER_STEPS.filter(([k]) => d?.steps[k]).length;
  const card = obj(d?.steps.card),
    mech = obj(d?.steps.mechanics),
    pl = obj(d?.steps.players),
    ed = obj(d?.steps.editor),
    ls = obj(d?.steps.lessons);
  const toDecision = (title: string, why: string) => {
    const nid = 'd' + uid();
    up(x => {
      x.decisions = [
        {
          id: nid,
          title: title.slice(0, 200),
          why: `${why}\n\nKaynak: ${c.name} araştırması`.slice(0, 3000),
          alts: '',
          status: 'open',
          date: todayIso(),
          sec: '',
        },
        ...(x.decisions || []),
      ];
    }, nid);
    toast.success('Karar kaydına açık soru olarak eklendi.');
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          Temeller
        </Button>
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-[24px] font-bold tracking-[-0.02em]">{str(card.title) || c.name || 'Adsız oyun'}</h2>
          <p className="truncate text-[13px] text-muted-foreground">
            {[str(card.genre), str(card.developer), str(card.released)].filter(Boolean).join(' · ') || 'Benzer oyun dosyası'}
          </p>
        </div>
        <a
          href={hltb(c.name)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground/[.05] px-3.5 text-[13px] font-medium hover:bg-foreground/[.09]"
        >
          <Clock />
          HowLongToBeat
          <ArrowSquareOut className="size-3" />
        </a>
        {d && done > 0 && (
          <Button variant="secondary" size="sm" onClick={() => pdfToast(() => dossierPdf(c, me.user))}>
            <Download />
            PDF
          </Button>
        )}
        {!readOnly &&
          !prog &&
          (done === 5 ? (
            <Button size="sm" variant="secondary" onClick={() => run(true)}>
              <ArrowsClockwise />
              Yeniden araştır
            </Button>
          ) : (
            <Button size="sm" onClick={() => run(false)}>
              <Robot />
              {done ? 'Araştırmaya devam et' : 'Araştır'}
            </Button>
          ))}
        {prog && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              stop.current.stop = true;
              toast('Bu adım bitince duracak.');
            }}
          >
            <Stop weight="fill" />
            Durdur
          </Button>
        )}
      </div>

      {(prog || (done > 0 && done < 5)) && (
        <Card className="p-4">
          <div className="grid gap-2 sm:grid-cols-5">
            {DOSSIER_STEPS.map(([k, name, doing]) => {
              const on = prog?.step === k,
                ok = !!d?.steps[k];
              return (
                <div
                  key={k}
                  data-step={k}
                  className={cn('rounded-[8px] p-3 text-[13px]', ok ? 'bg-success/[.1]' : on ? 'bg-primary/[.1]' : 'bg-foreground/[.04]')}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {ok ? '✓' : on ? <span className="size-3 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : '·'} {name}
                  </div>
                  {on && <div className="mt-1 text-[12.5px] text-muted-foreground">{doing}…</div>}
                </div>
              );
            })}
          </div>
          {prog?.queries.length ? (
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
              <MagnifyingGlass />
              Arananlar:{' '}
              {prog.queries.map(q => (
                <span key={q} className="rounded-full bg-foreground/[.05] px-2 py-0.5">
                  {q}
                </span>
              ))}
            </p>
          ) : null}
          {prog && (
            <p className="mt-2 text-[12.5px] text-muted-foreground">
              Her adım 10–60 saniye sürebilir. Sayfadan ayrılırsan biten adımlar kaydedilmiş olur, sonra "Araştırmaya devam et" dersin.
            </p>
          )}
        </Card>
      )}
      {d && (d.offline || []).length > 0 && (
        <Note tone="warning" icon={Warning} title="Web'de aranmadan yazıldı">
          {DOSSIER_STEPS.filter(([k]) => d.offline!.includes(k))
            .map(([, n]) => n)
            .join(', ')}{' '}
          bölümleri web araması olmadan, modelin kendi bilgisiyle yazıldı. Kaynak yok; bilgiler eski ya da hatalı olabilir, önemli kararlardan önce kontrol et.
          Ücretsiz web araması için Sistem → Yapay zekâ bölümüne bir <b>Tavily</b> anahtarı ekle (ayda 1.000 arama), sonra <b>Yeniden araştır</b> de.
        </Note>
      )}
      {err && (
        <Note tone="danger" icon={Warning} title="Araştırma durdu">
          {err}
          {/anahtar|Yapay zekâ/.test(err) &&
            (isAdmin ? (
              <>
                {' '}
                <button type="button" className="font-semibold underline" onClick={() => go('proje')}>
                  Sistem → Yapay zekâ
                </button>
              </>
            ) : (
              ' Yöneticiden anahtar eklemesini iste.'
            ))}
          {!readOnly && !/anahtar|Yapay zekâ/.test(err) && (
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => run()}>
                Kaldığı yerden devam et
              </Button>
            </div>
          )}
        </Note>
      )}

      {!d && !prog && (
        <Card className="grid place-items-center gap-3 py-14 text-center">
          <Newspaper className="size-9 text-muted-foreground" />
          <p className="max-w-[52ch] text-[14px] text-muted-foreground">
            Araştırma ajanı bu oyunu web'de araştırıp bir oyun editörü gibi dosyasını hazırlar: künye, mekanikler, oyuncuların sevdikleri ve şikâyetleri, editör
            yorumu ve oyunumuz için dersler.
          </p>
          {!readOnly && (
            <Button onClick={() => run(false)}>
              <Robot />
              Araştır
            </Button>
          )}
        </Card>
      )}

      {done > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
          <div className="grid gap-4">
            {d?.steps.editor && (
              <Card className="p-5 sm:p-6">
                <div className="mb-1 flex items-center gap-2 text-[12.5px] font-semibold text-primary">
                  <Newspaper weight="fill" />
                  Editör değerlendirmesi
                  {str(ed.rating) && (
                    <Badge tone="primary" className="ml-auto">
                      {str(ed.rating).split(/[.;]/)[0]}
                    </Badge>
                  )}
                </div>
                <h3 className="text-[21px] font-bold leading-snug tracking-[-0.02em]">{str(ed.headline)}</h3>
                <p className="mt-2 whitespace-pre-wrap text-[15px] leading-7">{str(ed.verdict)}</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Bullets title="Güçlü yanları" tone="success" items={list(ed.strengths).map(str)} />
                  <Bullets title="Zayıf yanları" tone="danger" items={list(ed.weaknesses).map(str)} />
                </div>
                {str(ed.for_whom) && (
                  <p className="mt-3 text-[13.5px] text-muted-foreground">
                    <b className="text-foreground">Kimler için:</b> {str(ed.for_whom)}
                  </p>
                )}
              </Card>
            )}
            {d?.steps.players && (
              <Card className="p-5">
                <h3 className="mb-3 text-[16px] font-semibold">Oyuncular ne diyor?</h3>
                {str(pl.sentiment) && <p className="mb-3 text-[14px]">{str(pl.sentiment)}</p>}
                <div className="grid gap-4 md:grid-cols-2">
                  <Opinions title="Sevilenler" icon={ThumbsUp} tone="success" items={list(pl.loved)} />
                  <Opinions title="Şikâyet edilenler" icon={ThumbsDown} tone="danger" items={list(pl.disliked)} />
                </div>
                {list(pl.quotes).length > 0 && (
                  <div className="mt-4 grid gap-2">
                    {list(pl.quotes)
                      .slice(0, 6)
                      .map((q, i) => (
                        <blockquote
                          key={i}
                          className={cn(
                            'flex gap-2 rounded-[8px] px-3.5 py-2.5 text-[13.5px]',
                            /olumsuz|negatif/i.test(str(q.tone)) ? 'bg-destructive/[.05]' : 'bg-success/[.06]',
                          )}
                        >
                          <Quotes weight="fill" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <span>
                            <i>{str(q.text)}</i> <span className="text-muted-foreground">· {str(q.source)}</span>
                          </span>
                        </blockquote>
                      ))}
                  </div>
                )}
                {str(pl.critics) && (
                  <p className="mt-3 text-[13.5px] text-muted-foreground">
                    <b className="text-foreground">Eleştirmenler:</b> {str(pl.critics)}
                  </p>
                )}
              </Card>
            )}
            {d?.steps.mechanics && (
              <Card className="p-5">
                <h3 className="mb-3 text-[16px] font-semibold">Mekanikler</h3>
                <div className="grid gap-2 text-[14px] sm:grid-cols-3">
                  {(
                    [
                      ['Anlık döngü', mech.core_loop],
                      ['Oturum / gün', mech.daily_loop],
                      ['Uzun vade', mech.long_term],
                    ] as const
                  ).map(
                    ([t, v]) =>
                      str(v) && (
                        <div key={t} className="rounded-[8px] bg-foreground/[.035] p-3">
                          <div className="text-[12.5px] font-semibold text-muted-foreground">{t}</div>
                          {str(v)}
                        </div>
                      ),
                  )}
                </div>
                <div className="mt-3 grid gap-2">
                  {list(mech.systems).map((x, i) => (
                    <div key={i} className="grid gap-0.5 rounded-[8px] px-3 py-2 hover:bg-foreground/[.03]">
                      <span className="font-semibold">{str(x.name)}</span>
                      <span className="text-[13.5px]">{str(x.how)}</span>
                      {str(x.why) && <span className="text-[13px] text-muted-foreground">→ {str(x.why)}</span>}
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid gap-1.5 text-[13.5px]">
                  {(
                    [
                      ['Ekonomi', mech.economy],
                      ['Oturum', mech.session],
                      ['Para kazanma', mech.monetization],
                      ['İlk saatler', mech.onboarding],
                    ] as const
                  ).map(
                    ([t, v]) =>
                      str(v) && (
                        <p key={t}>
                          <b>{t}:</b> {str(v)}
                        </p>
                      ),
                  )}
                </div>
              </Card>
            )}
          </div>

          <div className="grid gap-4">
            {d?.steps.card && (
              <Card className="p-5">
                <h3 className="mb-3 flex items-center gap-2 text-[16px] font-semibold">
                  <GameController weight="fill" className="text-info" />
                  Künye
                </h3>
                {str(card.pitch) && <p className="mb-3 text-[14px]">{str(card.pitch)}</p>}
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13.5px]">
                  {(
                    [
                      ['Tür', card.genre],
                      ['Geliştirici', card.developer],
                      ['Yayıncı', card.publisher],
                      ['Çıkış', card.released],
                      ['Platformlar', list(card.platforms).map(str).join(', ')],
                      ['Fiyat', card.price],
                      ['Ana süre', obj(card.playtime).main],
                      ['Tamamlama', obj(card.playtime).full],
                    ] as const
                  ).map(
                    ([t, v]) =>
                      str(v) && (
                        <Fragment key={t}>
                          <dt className="text-muted-foreground">{t}</dt>
                          <dd>{str(v)}</dd>
                        </Fragment>
                      ),
                  )}
                </dl>
                {str(obj(card.playtime).source) && (
                  <p className="mt-2 text-[11.5px] text-muted-foreground">
                    Süre kaynağı: {str(obj(card.playtime).source)}. Kesin süre için HowLongToBeat'e bak.
                  </p>
                )}
                {list(card.scores).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {list(card.scores).map((x, i) => (
                      <Badge key={i} tone="muted">
                        {str(x.where)}: {str(x.value)}
                      </Badge>
                    ))}
                  </div>
                )}
              </Card>
            )}
            {d?.steps.lessons && (
              <Card className="p-5">
                <h3 className="mb-3 flex items-center gap-2 text-[16px] font-semibold">
                  <Lightbulb weight="fill" className="text-warning" />
                  Oyunumuz için dersler
                </h3>
                <div className="grid gap-2">
                  {list(ls.take).map((x, i) => (
                    <div key={i} className="group rounded-[8px] bg-success/[.07] p-3 text-[13.5px]">
                      <div className="font-semibold">Al: {str(x.idea)}</div>
                      <div className="text-secondary-foreground">{str(x.why)}</div>
                      <div className="mt-1 flex items-center gap-2">
                        {str(x.pillar) && <Badge tone="success">{str(x.pillar)}</Badge>}
                        {!readOnly && (
                          <button
                            type="button"
                            className="ml-auto text-[12.5px] text-primary opacity-0 hover:underline group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                            onClick={() => toDecision(`Oyunumuza alalım mı: ${str(x.idea)}`, str(x.why))}
                          >
                            <Gavel className="inline size-3" /> Karar kaydına
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {list(ls.avoid).map((x, i) => (
                    <div key={'a' + i} className="group rounded-[8px] bg-destructive/[.06] p-3 text-[13.5px]">
                      <div className="font-semibold">Kaçın: {str(x.pitfall)}</div>
                      <div className="text-secondary-foreground">{str(x.why)}</div>
                      {!readOnly && (
                        <button
                          type="button"
                          className="mt-1 text-[12.5px] text-primary opacity-0 hover:underline group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                          onClick={() => toDecision(`Bundan nasıl kaçınacağız: ${str(x.pitfall)}`, str(x.why))}
                        >
                          <Gavel className="inline size-3" /> Karar kaydına
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {list(ls.differ).length > 0 && <Bullets title="Farklılaşma" tone="primary" items={list(ls.differ).map(str)} className="mt-3" />}
                {str(ls.scope_note) && (
                  <p className="mt-3 text-[13px] text-muted-foreground">
                    <b className="text-foreground">Kapsam dersi:</b> {str(ls.scope_note)}
                  </p>
                )}
                {!readOnly && (str(ls.scope_note) || list(ls.differ).length > 0) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-2"
                    onClick={() =>
                      up(x => {
                        const k = x.comps?.find(y => y.id === c.id);
                        if (k) {
                          k.take = list(ls.take)
                            .map(t => str(t.idea))
                            .slice(0, 3)
                            .join('; ')
                            .slice(0, 600);
                          k.differ = list(ls.differ).map(str).slice(0, 3).join('; ').slice(0, 600);
                        }
                      }, c.id)
                    }
                  >
                    Özeti tabloya yaz
                  </Button>
                )}
              </Card>
            )}
            {d && d.sources.length > 0 && (
              <Card className="p-5">
                <h3 className="mb-2 text-[16px] font-semibold">Kaynaklar ({d.sources.length})</h3>
                <ul className="grid gap-1 text-[13px]">
                  {d.sources.map(x => (
                    <li key={x.uri} className="truncate">
                      <a href={x.uri} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                        {x.title || x.uri}
                      </a>
                    </li>
                  ))}
                </ul>
                {d.entry && <SearchEntry html={d.entry} />}
                <p className="mt-3 text-[11.5px] text-muted-foreground">
                  Araştırma: {d.at ? new Date(d.at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '—'} ·
                  {d.entry ? 'Gemini ve Google araması' : 'Gemini ve web araması'}. Yapay zekâ özetidir; önemli kararlar öncesi kaynaklara bak.
                </p>
              </Card>
            )}
          </div>
        </div>
      )}
      {prog && !done && <Skeleton className="h-64 rounded-[10px]" />}
    </div>
  );
}

function Bullets({ title, items, tone, className }: { title: string; items: string[]; tone: 'success' | 'danger' | 'primary'; className?: string }) {
  if (!items.filter(Boolean).length) return null;
  return (
    <div className={className}>
      <div
        className={cn('mb-1 text-[12.5px] font-semibold', tone === 'success' ? 'text-success-fg' : tone === 'danger' ? 'text-destructive-fg' : 'text-primary')}
      >
        {title}
      </div>
      <ul className="grid list-disc gap-1 pl-5 text-[14px]">
        {items.filter(Boolean).map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function Opinions({ title, icon: I, tone, items }: { title: string; icon: React.ElementType; tone: 'success' | 'danger'; items: any[] }) {
  return (
    <div className="grid content-start gap-2">
      <div className={cn('flex items-center gap-1.5 text-[13.5px] font-semibold', tone === 'success' ? 'text-success-fg' : 'text-destructive-fg')}>
        <I weight="fill" />
        {title}
      </div>
      {items.map((x, i) => (
        <div key={i} className={cn('rounded-[8px] p-3 text-[13.5px]', tone === 'success' ? 'bg-success/[.06]' : 'bg-destructive/[.05]')}>
          <div className="flex items-start gap-2">
            <span className="font-semibold">{str(x.point)}</span>
            {str(x.how_common) && (
              <span className="ml-auto shrink-0 rounded-full bg-card px-2 py-0.5 text-[11.5px] text-muted-foreground">{str(x.how_common)}</span>
            )}
          </div>
          <div className="text-secondary-foreground">{str(x.detail)}</div>
          {str(x.where) && <div className="mt-0.5 text-[11.5px] text-muted-foreground">{str(x.where)}</div>}
        </div>
      ))}
    </div>
  );
}

/** Google'ın istediği arama önerileri kutusu; kendi stilleri sayfaya karışmasın diye gölge DOM'da. Sunucu betikleri temizledi. */
function SearchEntry({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = el.shadowRoot || el.attachShadow({ mode: 'open' });
    // Sunucu temizledi; burada da ikinci kez: betik, çerçeve, olay öznitelikleri ve http(s) dışı bağlantılar atılır
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,form,link,meta,base').forEach(n => n.remove());
    doc.querySelectorAll('*').forEach(n => {
      for (const at of [...n.attributes])
        if (/^on/i.test(at.name) || (/^(href|src|xlink:href)$/i.test(at.name) && !/^https?:/i.test(at.value.trim()))) n.removeAttribute(at.name);
    });
    root.innerHTML = doc.head.innerHTML + doc.body.innerHTML;
    root.querySelectorAll('a').forEach(a => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
  }, [html]);
  return <div ref={ref} className="mt-3" aria-label="Google arama önerileri" />;
}

/** Dosyanın PDF'i. */
function dossierPdf(c: Comp, by?: string) {
  const d = c.dossier!,
    card = obj(d.steps.card),
    ed = obj(d.steps.editor),
    pl = obj(d.steps.players),
    mech = obj(d.steps.mechanics),
    ls = obj(d.steps.lessons);
  return savePdf(`benzer-oyun-${c.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}`, { title: `${c.name} · benzer oyun dosyası`, by }, w => {
    w.title(str(card.title) || c.name, str(ed.headline) || str(card.pitch));
    if (str(ed.verdict)) {
      w.heading('Editör değerlendirmesi', 2);
      w.p(str(ed.verdict));
      if (str(ed.rating)) w.p(`**Puan:** ${str(ed.rating)}`);
    }
    const kv: [string, string][] = (
      [
        ['Tür', card.genre],
        ['Geliştirici', card.developer],
        ['Çıkış', card.released],
        ['Platformlar', list(card.platforms).map(str).join(', ')],
        ['Fiyat', card.price],
        ['Ana süre', obj(card.playtime).main],
      ] as [string, unknown][]
    )
      .filter(([, v]) => str(v))
      .map(([k, v]) => [k, str(v)]);
    if (kv.length) {
      w.heading('Künye', 2);
      w.kv(kv);
    }
    if (list(pl.loved).length) {
      w.heading('Sevilenler', 2);
      for (const x of list(pl.loved)) w.item(`**${str(x.point)}** — ${str(x.detail)}`);
    }
    if (list(pl.disliked).length) {
      w.heading('Şikâyet edilenler', 2);
      for (const x of list(pl.disliked)) w.item(`**${str(x.point)}** — ${str(x.detail)}`);
    }
    if (list(mech.systems).length) {
      w.heading('Mekanikler', 2);
      for (const x of list(mech.systems)) w.item(`**${str(x.name)}** — ${str(x.how)}`);
    }
    if (list(ls.take).length || list(ls.avoid).length) {
      w.heading('Oyunumuz için dersler', 2);
      for (const x of list(ls.take)) w.item(`**Al:** ${str(x.idea)} — ${str(x.why)}`);
      for (const x of list(ls.avoid)) w.item(`**Kaçın:** ${str(x.pitfall)} — ${str(x.why)}`);
    }
    if (d.sources.length) {
      w.heading('Kaynaklar', 2);
      for (const x of d.sources.slice(0, 25)) w.item(x.title || x.uri);
    }
  });
}

import { useEffect, useId, useState } from 'react';
import { useMotionPrefs } from '@/lib/motion';
import { loadVendor } from '@/lib/vendor';

let ready: Promise<any> | null = null;
let themeOf = '';

/** Tema ayarı ve önbellek anahtarı: aynı anahtar aynı SVG'yi verir. */
type Look = { key: string; opts: Record<string, unknown> };

const isDark = () => document.documentElement.classList.contains('dark');
const isEvo = () => document.documentElement.hasAttribute('data-evo');

/** Panelin renk token'ı ("240 11% 96%") → Mermaid'in okuyabildiği "hsl(240, 11%, 96%)". */
function token(css: CSSStyleDeclaration, name: string, fallback: string) {
  const [h, s, l] = css
    .getPropertyValue(name)
    .trim()
    .split('/')[0]
    .trim()
    .split(/[\s,]+/);
  return h && s && l ? `hsl(${h}, ${s}, ${l})` : fallback;
}

/**
 * Eski görünüm: Mermaid'in hazır temaları (anahtar "l"/"d", bugünkü gibi).
 * Yeni tasarım (evo): "base" tema, renkler panelin token'larından; gölge ve degrade yok, yazı sayfanınki.
 */
function look(): Look {
  const dark = isDark();
  if (!isEvo()) return { key: dark ? 'd' : 'l', opts: { theme: dark ? 'dark' : 'neutral', fontFamily: 'inherit' } };
  const css = getComputedStyle(document.documentElement);
  const card = token(css, '--card', dark ? '#1c1c1e' : '#ffffff');
  const fg = token(css, '--foreground', dark ? '#f5f5f5' : '#1c1c1e');
  const muted = token(css, '--muted-foreground', dark ? '#a1a1a6' : '#636366');
  const border = token(css, '--border', dark ? '#38383a' : '#e5e5ea');
  const surface = token(css, '--muted', dark ? '#2c2c2e' : '#f2f2f7');
  const primary = token(css, '--primary', dark ? '#0a84ff' : '#0071e3');
  const themeVariables = {
    darkMode: dark,
    fontFamily: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    fontSize: '13px',
    dropShadow: 'none',
    useGradient: false,
    background: card,
    primaryColor: card,
    primaryTextColor: fg,
    primaryBorderColor: border,
    secondaryColor: surface,
    secondaryTextColor: fg,
    secondaryBorderColor: border,
    tertiaryColor: surface,
    tertiaryTextColor: fg,
    tertiaryBorderColor: border,
    mainBkg: card,
    nodeBorder: border,
    nodeTextColor: fg,
    textColor: fg,
    titleColor: fg,
    lineColor: muted,
    arrowheadColor: muted,
    defaultLinkColor: muted,
    edgeLabelBackground: card,
    clusterBkg: surface,
    clusterBorder: border,
    noteBkgColor: surface,
    noteTextColor: fg,
    noteBorderColor: border,
    actorBkg: card,
    actorBorder: border,
    actorTextColor: fg,
    actorLineColor: muted,
    signalColor: muted,
    signalTextColor: fg,
    labelBoxBkgColor: card,
    labelBoxBorderColor: border,
    labelTextColor: fg,
    loopTextColor: fg,
    // vurgular: panelin ana rengi
    activationBorderColor: primary,
    activationBkgColor: surface,
    sequenceNumberColor: card,
    activeTaskBorderColor: primary,
    todayLineColor: primary,
    taskBorderColor: primary,
    taskBkgColor: surface,
    taskTextColor: fg,
    gridColor: border,
    pie1: primary,
    git0: primary,
    cScale0: primary,
  };
  return { key: 'e' + JSON.stringify(themeVariables), opts: { theme: 'base', themeVariables, fontFamily: themeVariables.fontFamily } };
}

/** Mermaid'i bir kez yükler; tema değişince yeniden ayarlar. Güvenlik: "strict" kipte bağlantılar ve betikler kapalıdır. */
function mermaid(l: Look) {
  if (!ready || themeOf !== l.key) {
    themeOf = l.key;
    ready = loadVendor('mermaid').then(m => {
      m.initialize({ startOnLoad: false, securityLevel: 'strict', ...l.opts, flowchart: { htmlLabels: false } });
      return m;
    });
    ready.catch(() => {
      ready = null; // indirilemediyse bir sonraki denemede yeniden yüklensin
    });
  }
  return ready;
}

/** Bir diyagramın en uzun bekleme süresi: kütüphanenin indirilmesi + çizim. */
const TIMEOUT_MS = 8000;

/**
 * Çizilmiş diyagramlar (tema + kod → SVG) ve süren çizimler.
 * Önizleme yeniden kurulduğunda aynı diyagram yeniden sıraya girmez: Mermaid çizimleri tek sırada yürütür,
 * her kurulumda yeni çizim eklemek sırayı şişirip "çiziliyor" durumunu sonsuza uzatıyordu.
 */
const done = new Map<string, string>();
const running = new Map<string, Promise<string>>();
let seq = 0;

function draw(code: string, l: Look): Promise<string> {
  const key = l.key + '\n' + code;
  const hit = done.get(key);
  if (hit !== undefined) return Promise.resolve(hit);
  const run = running.get(key);
  if (run) return run;
  const id = 'mmd-' + ++seq;
  const job = mermaid(l)
    .then(m => m.render(id, code))
    .then(({ svg }: { svg: string }) => {
      if (done.size > 50) done.clear();
      done.set(key, svg);
      return svg;
    })
    .catch((e: unknown) => {
      document.getElementById('d' + id)?.remove(); // mermaid hata çizimini sayfaya bırakabiliyor
      throw e;
    })
    .finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Diyagram zamanında çizilemedi. Sayfayı yenileyip tekrar dene.')), TIMEOUT_MS);
    p.then(
      v => {
        clearTimeout(t);
        resolve(v);
      },
      e => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Belgedeki ```mermaid bloğunu diyagram olarak çizer. Çizilemezse kısa bir hata ve isteğe bağlı olarak kaynak kodu gösterir. */
export function Mermaid({ code }: { code: string }) {
  const src = code.trim();
  const { evo } = useMotionPrefs(); // bayrak değişince yeniden çizilsin
  const lookKey = look().key;
  const cached = done.get(lookKey + '\n' + src);
  const [svg, setSvg] = useState(cached || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(cached === undefined);
  const [showSrc, setShowSrc] = useState(false);
  const srcId = 'mmd-src-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  useEffect(() => {
    let alive = true;
    const l = look();
    const hit = done.get(l.key + '\n' + src);
    if (hit !== undefined) {
      setSvg(hit);
      setErr('');
      setBusy(false);
      return;
    }
    setBusy(true);
    const t = setTimeout(() => {
      withTimeout(draw(src, l))
        .then(s => {
          if (!alive) return;
          setSvg(s);
          setErr('');
        })
        .catch((e: any) => {
          if (alive)
            setErr(
              String(e?.message || e)
                .split('\n')[0]
                .slice(0, 200),
            );
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [src, lookKey, evo]);
  return (
    <figure className="my-4 grid gap-2" aria-label="Diyagram">
      <div
        className="overflow-x-auto rounded-[8px] bg-card p-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
        role="img"
        aria-label={src.slice(0, 140)}
        hidden={!!err || !svg}
        // Mermaid "strict" kipte betik ve bağlantı içermeyen SVG üretir.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {busy && !err && <span className="text-[12px] text-muted-foreground">Diyagram çiziliyor…</span>}
      {err && (
        <div className="grid justify-items-start gap-1.5 rounded-[8px] bg-destructive/[.06] p-3 text-[13px]" role="alert">
          <span>
            <b className="text-destructive-fg">Diyagram çizilemedi:</b> {err}
          </span>
          <button
            type="button"
            aria-expanded={showSrc}
            aria-controls={srcId}
            onClick={() => setShowSrc(v => !v)}
            className="text-[12.5px] font-medium text-primary underline-offset-2 hover:underline"
          >
            {showSrc ? 'Kodu gizle' : 'Kodu göster'}
          </button>
          {showSrc && (
            // <pre> değil: önizlemedeki .md pre biçimi bunu ezerdi
            <div
              id={srcId}
              className="w-full overflow-x-auto whitespace-pre-wrap rounded-[6px] bg-foreground/[.04] p-2.5 font-mono text-[12.5px] leading-relaxed text-muted-foreground"
            >
              {code}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

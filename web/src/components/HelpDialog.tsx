import * as React from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

/**
 * Uygulama içi yardım (impeccable eleştirisi, sezgisel ilke 10): dış bağlantı olmadan kısa "nasıl yapılır" adımları.
 * Kaynak: docs/rapor-api.md, docs/mcp.md, ilgili görünümlerin kendisi
 * (TasksView, DocView, ProjectView, SystemView, board/tools.tsx kısayolları). Yalnız yeni tasarımda (?evo=1) açılır.
 */
export type HelpSection = 'tasks' | 'doc' | 'team' | 'backup' | 'keys' | 'reports' | 'ai';

type Topic = {
  /** Konu düğmesindeki kısa ad */
  label: string;
  title: string;
  intro: string;
  steps?: React.ReactNode[];
  keys?: { group: string; rows: [string, string][] }[];
  note?: string;
};

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const HELP: Record<HelpSection, Topic> = {
  tasks: {
    label: 'Görevler',
    title: 'Görevler ve kilometre taşları',
    intro: 'Görevler sayfası aynı iş listesini yedi görünümde gösterir; seçtiğin görünüm hatırlanır.',
    steps: [
      <>
        Görünümler: <b>Bugün</b>, <b>Tahta</b>, <b>Liste</b>, <b>Takvim</b>, <b>Zaman çizelgesi</b>, <b>Kapsam</b> ve <b>İlerleme</b>.
      </>,
      <>
        <b>Bugün</b> listesine en çok 3 iş girer (sekmedeki sayaç). Yer açmak için birini bitir ya da çıkar; öneriler yarım kalan ve acil işleri önce gösterir.
      </>,
      <>
        Tahtanın üstündeki kilometre taşı düğmeleri görevleri o hedefe göre süzer. Yeni taş: <b>Görev menüsü</b> (⋯) → <b>Yeni kilometre taşı</b>.
      </>,
      <>
        <b>Görevlerde ara</b> kutusu ve <b>Süz</b> menüsü disipline, boyuta ve türe göre daraltır; <b>Hatalar</b> yalnız açık hataları gösterir.
      </>,
      <>
        Tahtada kartı sürükleyerek sütun değiştir. Klavyeyle: karta Tab ile gel, <b>Enter</b> açar, <b>Boşluk</b> kaldırır, oklarla taşı, <b>Boşluk</b> bırakır,{' '}
        <b>Esc</b> vazgeçer.
      </>,
    ],
    note: '“Belgeden çıkar” tasarım belgesindeki maddelerden görev oluşturur; o görev bitince belgedeki maddesi de işaretlenir.',
  },
  doc: {
    label: 'Tasarım belgesi',
    title: 'Tasarım belgesi',
    intro: 'Oyunun tasarımı bölümlere ayrılır; her bölüm Markdown ile yazılır, önizlemede biçimlenir.',
    steps: [
      <>
        Bölüm listesinden birini seç; <b>Yeni bölüm ekle</b> ile yenisini aç. <b>[[Bölüm adı]]</b> yazarak başka bölüme bağlantı ver.
      </>,
      <>
        Her bölümün durumu var: <b>Boş</b>, <b>Taslak</b>, <b>İncelemede</b>, <b>Tamam</b>. Belgenin ilerleme yüzdesi bu durumlardan hesaplanır.
      </>,
      <>
        Diyagram için <b>```mermaid</b> kod bloğu yaz; araç çubuğundaki <b>Diyagram (akış şeması)</b> düğmesi örnek ekler. Önizlemede çizilir.
      </>,
      <>
        <b>Panodan ekle</b>: panolardaki görselleri, yaratıkları, renk paletini, fikir başlıklarını ve yapılacakları bölüme aktarır.
      </>,
    ],
    note: 'Belgeyi Markdown ya da PDF olarak indirmek için Ara ve komut ver (Ctrl K) penceresini kullan.',
  },
  team: {
    label: 'Ekip ve yetkiler',
    title: 'Ekip ve yetkiler',
    intro: 'Her projenin bir ya da birkaç sahibi ve üyeleri var; üyenin yetkisi modül modül verilir.',
    steps: [
      <>
        <b>Proje ayarları → Ekip → Üyeler</b>'de kişiyi ekle, sonra her modül için seviye seç.
      </>,
      <>
        <b>Yok</b>: modül menüde görünmez. <b>Görür</b>: bakar ve indirir. <b>Düzenler</b>: ekler ve değiştirir ama silemez. <b>Siler</b>: siler ve eski sürüme
        döner.
      </>,
      <>Proje sahibi her şeyi yapar; ekibi, yedeği ve rapor anahtarlarını yalnız sahip yönetir.</>,
      <>
        Sistem yöneticisi <b>Sistem → Projeler</b>'den projeyi <b>dondurabilir</b>: dondurulmuş projede herkes okur, kimse değiştiremez. <b>Yeniden aç</b> ile
        çözülür.
      </>,
    ],
    note: 'Bağladığın asistanın yetkisi de seninkini aşamaz.',
  },
  backup: {
    label: 'Yedek',
    title: 'Yedek ve geri yükleme',
    intro: 'Proje yedeği bu projenin panolarını, belgelerini, görevlerini, finansını, raporlarını ve görsellerini tek zip dosyasında toplar.',
    steps: [
      <>
        <b>Proje ayarları → Veri → Proje yedeği</b> → <b>Yedeği indir</b>.
      </>,
      <>
        Geri yüklemek için <b>Zip dosyası seç</b> → <b>Geri yükle</b>; şifren sorulur. Aynı panolar ve belgeler güncellenir, şimdiki halleri önce sürüm
        geçmişine kaydedilir.
      </>,
      <>Başka projenin yedeği yeni kayıtlar olarak eklenir: kayıtlar yeni kimlik alır, aralarındaki bağlar yeni kimliklere çevrilir.</>,
      <>
        <b>Tam yedek</b> (Sistem sayfası) yalnız sistem yöneticisine açıktır: her proje ayrı bir zip; her biri o projenin Proje yedeği bölümünden geri yüklenir.
      </>,
    ],
    note: 'Proje yedeğini yalnız proje sahibi indirip geri yükleyebilir. Yedek bütün içeriği taşır; güvenli bir yerde sakla.',
  },
  keys: {
    label: 'Kısayollar',
    title: 'Kısayollar',
    intro: 'Yazı alanındayken pano kısayolları çalışmaz; önce boş bir yere tıkla.',
    keys: [
      {
        group: 'Her yerde',
        rows: [
          [`${MOD} K`, 'Ara ve komut ver (sayfa, eylem, tema, yardım)'],
          ['Esc', 'Pencereyi kapat'],
        ],
      },
      {
        group: 'Görev tahtası',
        rows: [
          ['Enter', 'Kartı aç'],
          ['Boşluk, oklar', 'Kartı kaldır, taşı, bırak'],
        ],
      },
      {
        group: 'Tasarım belgesi (yazarken)',
        rows: [
          [`${MOD} B / ${MOD} I`, 'Kalın / italik'],
          [`${MOD} K`, 'Bağlantı'],
        ],
      },
      {
        group: 'Pano',
        rows: [
          ['N / D / T', 'Not / karar / test sonucu ekle'],
          ['Tab', 'Sıradaki kartı ekle'],
          ['1 – 6 / 0', 'Seçili kartlara durum ver / kaldır'],
          ['E · Enter', 'Seçili kartı düzenle · yazıyı düzenle'],
          ['P · V', 'Kalem · seçme aracı'],
          [`${MOD} D`, 'Kopyasını oluştur'],
          [`${MOD} Z / ${MOD} Shift Z`, 'Geri al / yinele'],
          [`${MOD} F`, 'Panoda ara'],
          ['Delete', 'Sil'],
          ['?', 'Panonun bütün kısayolları'],
        ],
      },
    ],
  },
  reports: {
    label: 'Rapor aracı',
    title: 'Rapor aracını bağlamak',
    intro: 'Rapor aracı her gün PDF rapor ve onaylı değişiklikleri bu projeye gönderir.',
    steps: [
      <>
        <b>Proje ayarları → Program erişimi → Rapor anahtarları</b>'nda yeni anahtar oluştur.
      </>,
      <>Anahtar yalnızca bir kez gösterilir: hemen kopyala ve rapor aracının ayarına yapıştır.</>,
      <>Araç günlük PDF raporu ve onaylı değişiklikleri gönderir; Raporlar sayfasında tarih sırasıyla görünür.</>,
    ],
    note: 'Anahtar panele giriş yapmaz, yalnızca bu projeye rapor gönderir. Sızdığını düşünürsen anahtarı silip yenisini oluştur.',
  },
  ai: {
    label: 'Claude, ChatGPT',
    title: "Claude ya da ChatGPT'yi bağlamak",
    intro: 'Asistan senin hesabınla, seçtiğin projede ve verdiğin yetkiyle çalışır.',
    steps: [
      <>
        <b>Hesabım → Yapay zekâ bağlantıları</b>'ndaki adresi kopyala.
      </>,
      <>
        <b>Claude:</b> Ayarlar → Bağlayıcılar → Özel bağlayıcı ekle → adresi yapıştır → Bağlan.
      </>,
      <>
        <b>ChatGPT:</b> Ayarlar → Uygulamalar → Geliştirici modu → Uygulama oluştur → adresi yapıştır, kimlik doğrulama OAuth.
      </>,
      <>Panelin izin ekranı açılır: projeyi ve modül yetkilerini seç, şifrenle onayla.</>,
    ],
    note: 'Asistanın yetkisi seninkini aşamaz; yaptığı her iş kayıtlarda “· Claude ile” gibi görünür. Bağlantıyı Hesabım ya da Proje ayarları’ndan kesebilirsin.',
  },
};

const ORDER = Object.keys(HELP) as HelpSection[];

/** Komut menüsü için konu listesi: `Yardım: <başlık>` öğeleri buradan kurulur. */
export const HELP_TOPICS: { id: HelpSection; title: string }[] = ORDER.map(id => ({ id, title: HELP[id].title }));

/** Aramada kullanılacak düz metin (JSX adımlarının içindeki yazılar dahil). */
function textOf(n: React.ReactNode): string {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(textOf).join(' ');
  if (React.isValidElement(n)) return textOf((n.props as { children?: React.ReactNode }).children);
  return '';
}
const fold = (t: string) => t.toLocaleLowerCase('tr');
const INDEX: Record<HelpSection, string> = Object.fromEntries(
  ORDER.map(id => {
    const h = HELP[id];
    const keys = (h.keys || []).flatMap(g => [g.group, ...g.rows.flat()]);
    return [id, fold([h.label, h.title, h.intro, textOf(h.steps), h.note || '', ...keys].join(' '))];
  }),
) as Record<HelpSection, string>;

function HelpBody({ section }: { section: HelpSection }) {
  const h = HELP[section];
  return (
    <section aria-label={h.title} className="grid gap-3">
      <div className="grid gap-1">
        <h3 className="text-[15px] font-semibold tracking-[-0.015em]">{h.title}</h3>
        <p className="text-[13px] text-muted-foreground">{h.intro}</p>
      </div>
      {h.steps && (
        <ol className="grid gap-2 text-[13px]">
          {h.steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground/[.07] text-[11.5px] font-semibold tabular-nums text-secondary-foreground">
                {i + 1}
              </span>
              <span className="pt-px leading-relaxed text-secondary-foreground">{s}</span>
            </li>
          ))}
        </ol>
      )}
      {h.keys?.map(g => (
        <div key={g.group} className="grid gap-1">
          <h4 className="text-[12.5px] font-semibold text-muted-foreground">{g.group}</h4>
          <dl className="grid grid-cols-[minmax(0,auto)_1fr] items-baseline gap-x-3 gap-y-1.5 text-[13px]">
            {g.rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt>
                  <kbd className="whitespace-nowrap rounded-[5px] bg-foreground/[.07] px-1.5 py-px font-sans text-[11.5px] font-medium text-secondary-foreground dark:bg-white/[.09]">
                    {k}
                  </kbd>
                </dt>
                <dd className="text-secondary-foreground">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ))}
      {h.note && (
        <p className="rounded-[8px] bg-foreground/[.04] px-3 py-2 text-[12.5px] leading-relaxed text-muted-foreground dark:bg-white/[.05]">{h.note}</p>
      )}
    </section>
  );
}

/** Konu seçimi + arama: başlıkta ve metinde geçen konular kalır; seçili konu elenirse ilk eşleşen gösterilir. */
function HelpPanel({ section, setSection }: { section: HelpSection; setSection: (s: HelpSection) => void }) {
  const [q, setQ] = React.useState('');
  const needle = fold(q.trim());
  const shown = needle ? ORDER.filter(id => INDEX[id].includes(needle)) : ORDER;
  const current = shown.includes(section) ? section : shown[0];
  return (
    <div className="grid gap-4">
      <div className="grid gap-2.5">
        <Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Yardımda ara" aria-label="Yardımda ara" autoComplete="off" />
        {shown.length > 0 && (
          <div role="group" aria-label="Yardım konuları" className="flex flex-wrap gap-1.5">
            {shown.map(id => (
              <button
                key={id}
                type="button"
                aria-pressed={id === current}
                onClick={() => setSection(id)}
                className={cn(
                  'rounded-full px-2.5 py-1 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                  id === current
                    ? 'bg-primary/[.12] text-foreground dark:bg-primary/[.22]'
                    : 'bg-foreground/[.05] text-secondary-foreground hover:bg-foreground/[.09] dark:bg-white/[.07]',
                )}
              >
                {HELP[id].label}
              </button>
            ))}
          </div>
        )}
      </div>
      {current ? (
        <HelpBody section={current} />
      ) : (
        <p role="status" className="py-6 text-center text-[13px] text-muted-foreground">
          “{q.trim()}” için yardım bulunamadı.
        </p>
      )}
    </div>
  );
}

/**
 * Yardım penceresini açan kanca: `[pencere, aç]`. Pencere öğesini ağaca koy, `aç('reports')` istenen bölümle açar.
 * Her çağıran kendi penceresini taşır (useConfirm gibi); bu yüzden aynı anda iki pencere açılmaz.
 */
export function useHelp(): [React.ReactNode, (section?: HelpSection) => void] {
  const [open, setOpen] = React.useState(false);
  const [section, setSection] = React.useState<HelpSection>(ORDER[0]);
  const [visit, setVisit] = React.useState(0);
  const show = React.useCallback((s: HelpSection = ORDER[0]) => {
    setSection(s);
    setVisit(v => v + 1);
    setOpen(true);
  }, []);
  const node = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent side="center" title="Yardım" description="Panelin kısa kullanım rehberi">
        {/* Arama her açılışta sıfırlanır (yeni anahtar) */}
        <HelpPanel key={visit} section={section} setSection={setSection} />
      </DialogContent>
    </Dialog>
  );
  return [node, show];
}

/** Boş durum eyleminin ya da bir ayar alanının yanındaki küçük "Nasıl?" düğmesi. */
export function HelpLink({ section, className, children = 'Nasıl?' }: { section: HelpSection; className?: string; children?: React.ReactNode }) {
  const [dlg, show] = useHelp();
  return (
    <>
      <button
        type="button"
        onClick={() => show(section)}
        className={cn(
          'rounded-[6px] px-1 text-[12.5px] font-medium text-accent-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
          className,
        )}
      >
        {children}
      </button>
      {dlg}
    </>
  );
}

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bot, ExternalLink, KeyRound, RefreshCw, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useMotionPrefs } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Badge, Card, CardBody, CardFooter, CardHeader, Progress, Skeleton } from '@/components/ui/misc';

export type AiSettings = {
  has_key: boolean;
  last4: string;
  model: string;
  limit: number;
  used: number;
  tokens: number;
  month: string;
  search?: boolean;
  /** Bu ay yapılan Tavily araması (panelin saydığı) */
  searches?: number;
  /** Tavily: anahtar durumu ve Tavily'nin bildirdiği bu ayki kullanım */
  web?: { has_key: boolean; last4: string; used: number | null; limit: number | null };
};

/** Sistem → Yapay zekâ: Gemini anahtarı (sunucuda şifreli; tarayıcıya yalnızca son 4 karakter gelir), model ve aylık sınır. */
export function AiCard({ ask }: { ask: (o: any) => void }) {
  const [s, setS] = useState<AiSettings | null>(null);
  const [key, setKey] = useState('');
  const [webKey, setWebKey] = useState('');
  const [model, setModel] = useState('');
  const [limit, setLimit] = useState(150);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<'' | 'save' | 'models'>('');
  const [err, setErr] = useState('');
  const { evo } = useMotionPrefs();
  const adopt = (x: AiSettings) => {
    setS(x);
    setModel(x.model);
    setLimit(x.limit);
    setKey('');
    setWebKey('');
  };
  useEffect(() => {
    api<AiSettings>('ai_settings')
      .then(adopt)
      .catch(() => {});
  }, []);

  /** Anahtarı kaldırmak (onay penceresinden) */
  const save = async (k: string, w: string) => {
    setErr('');
    setBusy('save');
    try {
      adopt(await api<AiSettings>('ai_settings_save', { json: { key: k, web_key: w, model, limit } }));
      toast.success('Anahtar kaldırıldı.');
    } catch (x: any) {
      setErr(x?.message || String(x));
    } finally {
      setBusy('');
    }
  };
  /** Önemli işlem: Kaydet düğmesi yürütür (yeni tasarımda onay düğmede görünür); hata formun altında yazılır */
  const saveKeys = async () => {
    setErr('');
    adopt(await api<AiSettings>('ai_settings_save', { json: { key, web_key: webKey, model, limit } }));
    if (!evo) toast.success('Yapay zekâ ayarları kaydedildi.');
  };
  const fetchModels = async () => {
    setErr('');
    setBusy('models');
    try {
      const r = await api<{ models: string[] }>('ai_models');
      setModels(r.models);
      if (!model && r.models[0]) setModel(r.models.find(m => /flash/.test(m) && !/lite/.test(m)) || r.models[0]);
      toast.success(`${r.models.length} model bulundu. Anahtar çalışıyor.`);
    } catch (x: any) {
      setErr(x?.message || String(x));
    } finally {
      setBusy('');
    }
  };
  const remove = () =>
    ask({
      title: 'Gemini anahtarı kaldırılsın mı?',
      danger: true,
      confirm: 'Kaldır',
      password: false,
      desc: 'Araştırma ajanı çalışmaz. Hazırlanmış oyun dosyaları silinmez.',
      run: () => save('-', ''),
    });
  const removeWeb = () =>
    ask({
      title: 'Tavily anahtarı kaldırılsın mı?',
      danger: true,
      confirm: 'Kaldır',
      password: false,
      desc: 'Araştırma ajanı web’de arama yapmadan, modelin kendi bilgisiyle yazar.',
      run: () => save('', '-'),
    });
  const web = s?.web;
  if (!s)
    return (
      <Card>
        <CardBody>
          <Skeleton className="h-24" />
        </CardBody>
      </Card>
    );
  const opts = Array.from(new Set([...(model ? [model] : []), ...models]));

  return (
    <Card>
      <CardHeader title="Araştırma ajanı (Gemini + Tavily)" sub="Tasarım belgesindeki benzer oyunları web'de araştırır." icon={Bot} tone="info">
        {s.has_key ? (
          <Badge tone="success" dot>
            Anahtar var · …{s.last4}
          </Badge>
        ) : (
          <Badge tone="muted">Anahtar yok</Badge>
        )}
      </CardHeader>
      <form onSubmit={e => e.preventDefault()}>
        <CardBody className="grid gap-4">
          {!s.has_key && (
            <ol className="grid list-decimal gap-1 pl-5 text-[13px] leading-relaxed text-secondary-foreground">
              <li>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                  Google AI Studio <ExternalLink className="inline size-3" />
                </a>{' '}
                sayfasını aç, Google hesabınla gir.
              </li>
              <li>
                <b>Create API key</b> düğmesine bas, anahtarı kopyala.
              </li>
              <li>
                Aşağıdaki kutuya yapıştır, <b>Kaydet</b>'e bas. Anahtarı başka hiçbir yere (sohbet dahil) yazma.
              </li>
            </ol>
          )}
          <Field label={s.has_key ? 'Yeni anahtar (değiştirmeyeceksen boş bırak)' : 'Gemini API anahtarı'}>
            <Input
              type="password"
              value={key}
              onChange={e => setKey(e.target.value.trim())}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              placeholder={s.has_key ? `…${s.last4}` : 'AIza…'}
            />
          </Field>
          <section aria-labelledby="ai-web" className="grid gap-2.5 rounded-[10px] bg-foreground/[.03] p-3 dark:bg-white/[.04]">
            <div className="flex flex-wrap items-center gap-2">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <h3 id="ai-web" className="text-[13px] font-semibold">
                Web araması (Tavily)
              </h3>
              {web?.has_key ? (
                <Badge tone="success" dot>
                  Anahtar var · …{web.last4}
                </Badge>
              ) : (
                <Badge tone="muted">Anahtar yok</Badge>
              )}
              {web?.has_key && web.used != null && web.limit != null && (
                <span className="ml-auto text-[12.5px] tabular-nums text-muted-foreground">
                  Tavily: bu ay {web.used.toLocaleString('tr-TR')} / {web.limit.toLocaleString('tr-TR')} arama
                </span>
              )}
            </div>
            <p className="text-[12.5px] leading-relaxed text-secondary-foreground">
              Ajan oyunu önce Tavily ile web’de arar, bulduğu sayfaları Gemini’ye kaynak olarak verir. Gemini’nin ücretsiz katmanında Google araması olmadığı
              için bu yol ücretsiz kalır: Tavily ayda 1.000 arama veriyor, bir oyun dosyası 6 arama harcar. Tavily’ye yalnızca oyun adları gider.
            </p>
            {!web?.has_key && (
              <ol className="grid list-decimal gap-1 pl-5 text-[12.5px] leading-relaxed text-secondary-foreground">
                <li>
                  <a
                    href="https://app.tavily.com/home"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-accent-foreground hover:underline"
                  >
                    app.tavily.com <ExternalLink className="inline size-3" />
                  </a>{' '}
                  sayfasını aç, Google hesabınla ya da e-postanla ücretsiz kaydol (kredi kartı istemez).
                </li>
                <li>
                  <b>API Keys</b> bölümündeki anahtarı (tvly- ile başlar) kopyala.
                </li>
                <li>
                  Aşağıdaki kutuya yapıştır, <b>Kaydet</b>’e bas. Anahtarı başka hiçbir yere (sohbet dahil) yazma.
                </li>
              </ol>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <Field label={web?.has_key ? 'Yeni Tavily anahtarı (değiştirmeyeceksen boş bırak)' : 'Tavily API anahtarı'} className="min-w-[240px] flex-1">
                <Input
                  type="password"
                  value={webKey}
                  onChange={e => setWebKey(e.target.value.trim())}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder={web?.has_key ? `…${web.last4}` : 'tvly-…'}
                />
              </Field>
              {web?.has_key && (
                <Button type="button" variant="ghost" onClick={removeWeb}>
                  Kaldır
                </Button>
              )}
            </div>
          </section>
          <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
            <Field label="Model">
              <div className="flex gap-2">
                <NativeSelect value={model} onChange={e => setModel(e.target.value)} className="flex-1">
                  {!model && <option value="">Varsayılan (gemini-3.8-flash)</option>}
                  {opts.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </NativeSelect>
                <Button
                  type="button"
                  variant="secondary"
                  busy={busy === 'models'}
                  disabled={!s.has_key}
                  onClick={fetchModels}
                  title="Anahtarı dener ve modelleri getirir"
                >
                  <RefreshCw />
                  Modeller
                </Button>
              </div>
            </Field>
            <Field label="Aylık adım sınırı">
              <Input type="number" min={0} max={5000} value={limit} onChange={e => setLimit(Number(e.target.value))} />
            </Field>
          </div>
          <div className="grid gap-1.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Bu ay ({s.month})</span>
              <span>
                {s.used} / {s.limit} adım · {s.tokens.toLocaleString('tr-TR')} token{web?.has_key ? ` · ${s.searches ?? 0} web araması` : ''}
              </span>
            </div>
            <Progress value={s.limit ? Math.min(100, (s.used / s.limit) * 100) : 0} />
            <p className="text-xs text-muted-foreground">
              Bir oyunun tam dosyası 5 adımdır. Ücretsiz katmanda Google'ın dakikalık ve günlük sınırları da vardır; dolarsa biraz bekleyip devam edersin.
              Ücretsiz katmanda Google gönderilen metni ürünlerini geliştirmek için kullanabilir; buradan yalnızca oyun adları, toplanan bilgiler ve tasarım
              sütunların gider.
            </p>
          </div>
          {s.has_key && s.search === false && !web?.has_key && (
            <p className="rounded-[12px] bg-warning/[.1] px-3 py-2 text-[13px]">
              Bu anahtarda <b>Google araması kapalı</b> (ücretsiz katman). Ajan web'de aramadan, modelin kendi bilgisiyle yazıyor. Google AI Studio'da
              faturalandırmayı açarsan ayda 5.000 arama ücretsiz gelir; açtıktan sonra burada <b>Kaydet</b>'e bas, arama yeniden denenir. Ücretsiz yol: yukarıya
              bir <b>Tavily</b> anahtarı ekle.
            </p>
          )}
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <KeyRound className="size-3.5" />
            Anahtar sunucuda şifreli durur, tarayıcıya geri gönderilmez; yalnızca son 4 karakteri görünür.
          </p>
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
        </CardBody>
        <CardFooter>
          {s.has_key && (
            <Button type="button" variant="destructive-soft" onClick={remove}>
              Anahtarı kaldır
            </Button>
          )}
          <Button
            type="submit"
            onAction={saveKeys}
            done="Kaydedildi"
            onFail={x => setErr(x.message)}
            busy={busy === 'save'}
            disabled={!s.has_key && !key && !webKey}
          >
            Kaydet
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

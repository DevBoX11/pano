/*
 * Sistem → Rapor anahtarları (yönetici). Rapor aracı panele rapor ve onaylı değişiklik göndermek için bu anahtarı kullanır.
 * Anahtar oluşturulunca yalnızca bir kez gösterilir; sunucuda özeti saklanır. Anahtar yalnızca report_add ve approval_add uçlarında geçer.
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { ago } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Card, CardBody, CardHeader, Empty, Note, Skeleton } from '@/components/ui/misc';

type Key = { id: number; name: string; hint: string; created_at: string; last_used_at: string | null; last_ip: string | null };
const mb = (b: number) => Math.round(b / 1048576) + ' MB';
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));

export function ReportKeysCard({ ask }: { ask: (o: any) => void }) {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [limit, setLimit] = useState<{ max: number; server: number } | null>(null);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(
    () =>
      api<{ keys: Key[]; max: number; server_limit: number }>('report_keys')
        .then(r => {
          setKeys(r.keys);
          setLimit({ max: r.max, server: r.server_limit });
        })
        .catch(e => setErr(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  /** Önemli işlem: düğme yürütür ve onayı gösterir; yeni anahtar hemen üstte belirir, hata altta yazılır. */
  const create = async () => {
    const n = name.trim();
    if (!n) return false;
    setErr('');
    const r = await api<{ key: string; keys: Key[] }>('report_key_create', { json: { name: n } });
    setKeys(r.keys);
    setFresh({ name: n, key: r.key });
    setName('');
  };
  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(
      () => toast.success('Anahtar kopyalandı.'),
      () => toast.error('Kopyalanamadı; anahtarı seçip elle kopyala.'),
    );
  const revoke = (k: Key) =>
    ask({
      title: `"${k.name}" anahtarı iptal edilsin mi?`,
      danger: true,
      confirm: 'İptal et',
      password: false,
      desc: 'Bu anahtarı kullanan program artık rapor ve onaylı değişiklik gönderemez. Gönderilmiş raporlar silinmez.',
      run: async () => {
        setKeys((await api<{ keys: Key[] }>('report_key_revoke', { json: { id: k.id } })).keys);
        if (fresh && k.hint === fresh.key.slice(-4)) setFresh(null);
        toast.success('Anahtar iptal edildi.');
      },
    });

  return (
    <Card>
      <CardHeader title="Rapor anahtarları" sub="Rapor aracının panele PDF rapor ve onaylı değişiklik göndermesi için" icon={KeyRound} tone="primary" />
      <CardBody className="grid gap-4">
        {fresh && (
          <Note tone="warning" title={`"${fresh.name}" anahtarı oluşturuldu`}>
            <p className="mb-2">
              Anahtarı şimdi kopyala ve rapor aracının ayarına yapıştır. Bu ekrandan çıkınca bir daha gösterilmez; kaybedersen iptal edip yenisini oluşturursun.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 select-all break-all rounded-[7px] bg-background/70 px-2.5 py-2 font-mono text-[12.5px]">{fresh.key}</code>
              <Button size="sm" onClick={() => copy(fresh.key)}>
                <Copy />
                Kopyala
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
                Kaydettim, gizle
              </Button>
            </div>
          </Note>
        )}

        <form onSubmit={e => e.preventDefault()} className="flex flex-wrap items-end gap-2">
          <Field label="Yeni anahtarın adı" className="min-w-[220px] flex-1">
            <Input id="report-key-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Ör. Günlük rapor aracı" />
          </Field>
          <Button type="submit" onAction={create} done="Oluşturuldu" onFail={x => setErr(errMsg(x))} disabled={!name.trim()}>
            <Plus />
            Anahtar oluştur
          </Button>
        </form>
        {err && <p className="text-[13px] text-destructive-fg">{err}</p>}

        {keys === null ? (
          <Skeleton className="h-16" />
        ) : keys.length === 0 ? (
          <Empty icon={KeyRound} title="Etkin anahtar yok">
            Rapor aracı için bir anahtar oluştur.
          </Empty>
        ) : (
          <ul className="grid gap-1.5">
            {keys.map(k => (
              <li key={k.id} className="flex items-center gap-3 rounded-[8px] bg-foreground/[.04] px-3 py-2.5">
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-[13px]">
                  <div className="truncate font-medium">
                    {k.name} <span className="font-mono text-[12px] font-normal text-muted-foreground">mgr_…{k.hint}</span>
                  </div>
                  <div className="truncate text-[12.5px] text-muted-foreground">
                    {k.last_used_at ? `Son kullanım ${ago(new Date(k.last_used_at))}${k.last_ip ? ' · ' + k.last_ip : ''}` : 'Henüz kullanılmadı'} · Oluşturuldu{' '}
                    {ago(new Date(k.created_at))}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => revoke(k)}>
                  İptal et
                </Button>
              </li>
            ))}
          </ul>
        )}
        {limit && limit.server > 0 && limit.server < limit.max ? (
          <Note tone="warning" title={`Sunucu en çok ${mb(limit.server)} yüklemeye izin veriyor`}>
            Panel {mb(limit.max)}'a kadar PDF kabul eder, ama sunucunun PHP sınırı daha düşük. hPanel → PHP Yapılandırması → PHP seçenekleri bölümünde{' '}
            <code className="font-mono">upload_max_filesize</code> ve <code className="font-mono">post_max_size</code> değerlerini en az <b>110M</b> yap.
          </Note>
        ) : limit ? (
          <p className="text-[12.5px] text-muted-foreground">
            PDF en çok {mb(limit.max)} olabilir. Sunucunun yükleme sınırı: {limit.server > 0 ? mb(limit.server) : 'sınırsız'}.
          </p>
        ) : null}
        <p className="text-[12.5px] text-muted-foreground">
          Anahtar yalnızca rapor ve onaylı değişiklik göndermeye yarar; panele giriş yapmaz, başka hiçbir işlemde geçmez. Program anahtarı{' '}
          <code className="font-mono">Authorization: Bearer</code> başlığıyla gönderir.
        </p>
      </CardBody>
    </Card>
  );
}

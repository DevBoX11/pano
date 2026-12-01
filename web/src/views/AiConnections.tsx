import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Unplug } from 'lucide-react';
import { api } from '@/lib/api';
import { ago } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/misc';
import { HelpLink } from '@/components/HelpDialog';
import { useMotionPrefs } from '@/lib/motion';

type Grant = {
  id: number;
  client_name: string;
  project?: string;
  username?: string;
  perms: Record<string, string>;
  owner_actions: boolean;
  created_at: string | null;
  last_used_at: string | null;
};
type Ask = (o: { title: string; desc?: React.ReactNode; confirm: string; danger?: boolean; password?: boolean; run: () => Promise<void> }) => void;

const LEVEL: Record<string, string> = { view: 'Görür', edit: 'Düzenler', delete: 'Siler' };
const MODULE: Record<string, string> = {
  board: 'Pano',
  tasks: 'Görevler',
  gdd: 'GDD',
  finance: 'Finans',
  reports: 'Raporlar',
  shares: 'Paylaşım',
  ai: 'Yapay zekâ',
};
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));

/** Bağlantının yetki özeti: "Pano: Düzenler · Görevler: Görür" (Yok olanlar yazılmaz). */
function summary(g: Grant): string {
  const parts = Object.entries(g.perms)
    .filter(([, v]) => v !== 'none')
    .map(([k, v]) => `${MODULE[k] || k}: ${LEVEL[v] || v}`);
  return (parts.length ? parts.join(' · ') : 'Hiçbir modül') + (g.owner_actions ? ' · sahip işleri' : '');
}

function GrantList({ list, who, onRevoke }: { list: Grant[] | null; who: (g: Grant) => string; onRevoke: (g: Grant) => void }) {
  if (!list) return <Skeleton className="h-16" />;
  if (!list.length) return <p className="text-[13px] text-muted-foreground">Bağlı asistan yok.</p>;
  return (
    <ul className="grid gap-2">
      {list.map(g => (
        <li key={g.id} className="flex flex-wrap items-start justify-between gap-2 rounded-[10px] bg-foreground/[.035] p-3 dark:bg-white/[.05]">
          <div className="grid min-w-0 gap-0.5">
            <b className="text-[13.5px] font-semibold">
              {g.client_name} <Badge tone="muted">{who(g)}</Badge>
            </b>
            <span className="text-xs text-muted-foreground">{summary(g)}</span>
            <span className="text-xs text-muted-foreground">
              Bağlandı {g.created_at ? ago(new Date(g.created_at)) : '—'} · son kullanım {g.last_used_at ? ago(new Date(g.last_used_at)) : 'hiç'}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => onRevoke(g)}>
            <Unplug />
            Bağlantıyı kes
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Hesabım: kişinin kendi asistan bağlantıları ve nasıl bağlanacağı. */
export function AiConnectionsPanel({ ask }: { ask: Ask }) {
  const [data, setData] = useState<{ mcp_url: string; grants: Grant[] } | null>(null);
  const load = useCallback(
    () =>
      api<{ mcp_url: string; grants: Grant[] }>('ai_grants')
        .then(setData)
        .catch(e => toast.error(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const revoke = (g: Grant) =>
    ask({
      title: `${g.client_name} bağlantısı kesilsin mi?`,
      danger: true,
      confirm: 'Bağlantıyı kes',
      password: false,
      desc: 'Asistan bu projede artık hiçbir şey yapamaz. Yeniden bağlamak için asistanın ekranından tekrar izin vermen gerekir.',
      run: async () => {
        await api('ai_grant_revoke', { json: { id: g.id } });
        toast.success('Bağlantı kesildi.');
        load();
      },
    });
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <p className="text-[13px]">Claude ya da ChatGPT bu adresle panele bağlanır, senin adına seçtiğin projede ve verdiğin yetkiyle çalışır:</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-[8px] bg-foreground/[.06] px-2.5 py-1.5 text-[12.5px] dark:bg-white/[.08]">{data?.mcp_url || '…'}</code>
          <Button
            variant="outline"
            size="sm"
            disabled={!data}
            onClick={() => data && navigator.clipboard.writeText(data.mcp_url).then(() => toast.success('Adres kopyalandı.'))}
          >
            <Copy />
            Kopyala
          </Button>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-[12.5px] text-muted-foreground">
          <li>Claude: Ayarlar → Bağlayıcılar (Connectors) → Özel bağlayıcı ekle → adresi yapıştır.</li>
          <li>ChatGPT: Ayarlar → Uygulamalar (Apps) → Geliştirici modu → Uygulama oluştur → adresi yapıştır, kimlik doğrulama OAuth.</li>
          <li>Panelin izin ekranı açılır: projeyi ve asistanın yetkilerini seç, şifrenle onayla.</li>
        </ol>
      </div>
      <GrantList list={data?.grants || null} who={g => g.project || ''} onRevoke={revoke} />
    </div>
  );
}

/** Proje ayarları: projedeki bütün asistan bağlantıları (sahip). */
export function ProjectAiConnections({ ask }: { ask: Ask }) {
  const { evo } = useMotionPrefs();
  const [list, setList] = useState<Grant[] | null>(null);
  const load = useCallback(
    () =>
      api<{ grants: Grant[] }>('project_ai_grants')
        .then(r => setList(r.grants))
        .catch(e => toast.error(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const revoke = (g: Grant) =>
    ask({
      title: `${g.username} kişisinin ${g.client_name} bağlantısı kesilsin mi?`,
      danger: true,
      confirm: 'Bağlantıyı kes',
      password: false,
      desc: 'Asistan bu projede artık hiçbir şey yapamaz.',
      run: async () => {
        await api('project_ai_grant_revoke', { json: { id: g.id } });
        toast.success('Bağlantı kesildi.');
        load();
      },
    });
  const grants = <GrantList list={list} who={g => `@${g.username}`} onRevoke={revoke} />;
  if (!evo) return grants;
  // Yeni tasarım: bağlamanın nasıl yapıldığı uygulama içi yardımda (ikinci eleştiri turu #3)
  return (
    <div className="grid gap-2">
      {grants}
      <p className="text-[12.5px] text-muted-foreground">
        Ekip üyeleri asistanlarını kendi Hesabım sayfalarından bağlar. <HelpLink section="ai">Nasıl?</HelpLink>
      </p>
    </div>
  );
}

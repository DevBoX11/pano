import { useCallback, useEffect, useState } from 'react';
import { EvoIcon } from '@/components/ui/evo-icon';
import { FolderPlus as PhFolderPlus, Snowflake } from '@phosphor-icons/react';
import { useMotionPrefs } from '@/lib/motion';
import { toast } from 'sonner';
import { FolderPlus, Folders, MoreHorizontal, Pause, Pencil, Play, Trash2, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtBytes } from '@/lib/utils';
import { Page, PageHeader } from '@/components/layout';
import { useConfirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Badge, Card, CardHeader, Empty, Note, Skeleton } from '@/components/ui/misc';

type Project = { id: number; name: string; owners: string[]; members: number; quota_bytes: number; used_bytes: number; frozen: boolean; created_at: string };
const GB = 1073741824;
/**
 * Yeni tasarım: alan her yerde aynı biçimde ("1,4 MB / 2,00 GB"); boş proje "—" değil "0 MB" yazar.
 * Proje ayarları da bunu kullanır.
 */
export const fmtUsage = (used: number, quota: number) => `${used ? fmtBytes(used) : '0 MB'} / ${fmtBytes(quota)}`;
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));

/** Sistem → Projeler: geliştiricilerin projeleri. Sistem yöneticisi projelerin içini görmez; yalnızca sahipleri, üye sayısını ve alanı görür. */
export function ProjectsView() {
  const { evo } = useMotionPrefs();
  const [list, setList] = useState<Project[] | null>(null);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [ownerFor, setOwnerFor] = useState<Project | null>(null);
  const [dlg, ask] = useConfirm();
  const load = useCallback(
    () =>
      api<{ projects: Project[] }>('projects')
        .then(r => {
          setList(r.projects);
          setErr('');
        })
        .catch(e => setErr(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const freeze = async (p: Project) => {
    try {
      await api('project_freeze', { json: { id: p.id, frozen: !p.frozen } });
      toast.success(p.frozen ? `${p.name} yeniden açıldı.` : `${p.name} donduruldu. Üyeleri yalnızca okuyabilir.`);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const del = (p: Project) =>
    ask({
      title: `${p.name} silinsin mi?`,
      danger: true,
      confirm: 'Projeyi sil',
      password: false,
      desc: 'Projenin panoları, belgeleri, görevleri, finans kayıtları, raporları, görselleri ve üyelikleri kalıcı olarak silinir. Hesaplar silinmez. Bu işlem geri alınamaz.',
      run: async () => {
        await api('project_delete', { json: { id: p.id } });
        toast.success(`${p.name} silindi.`);
        load();
      },
    });

  return (
    <Page>
      <PageHeader title="Projeler" desc="Her geliştiricinin kendi projesi. İçeriği yalnızca projenin üyeleri görür.">
        <Button onClick={() => setAdding(true)}>
          <EvoIcon evo={PhFolderPlus} old={FolderPlus} />
          Proje aç
        </Button>
      </PageHeader>

      <Card>
        <CardHeader title="Bütün projeler" sub={list ? `${list.length} proje` : ' '} icon={Folders} tone="pink" />
        {err && <p className="px-6 py-4 text-[13px] text-destructive">{err}</p>}
        {!list && !err ? (
          <div className="grid gap-3 p-6">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : list && list.length === 0 ? (
          <Empty icon={Folders} title="Henüz proje yok" />
        ) : (
          list && (
            <div className="overflow-x-auto">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Proje</th>
                    <th>Sahip</th>
                    <th>Üye</th>
                    <th>Alan</th>
                    <th>Durum</th>
                    <th className="w-0" />
                  </tr>
                </thead>
                <tbody>
                  {list.map(p => (
                    <tr key={p.id}>
                      <td>
                        <b className="whitespace-nowrap text-[13.5px] font-semibold text-foreground">{p.name}</b>
                      </td>
                      <td className="text-[13px]">{p.owners.join(', ') || '—'}</td>
                      <td className="text-[13px] tabular-nums">{p.members}</td>
                      <td className="whitespace-nowrap text-[13px] tabular-nums">
                        {evo ? (
                          fmtUsage(p.used_bytes, p.quota_bytes)
                        ) : (
                          <>
                            {fmtBytes(p.used_bytes)} / {Math.round(p.quota_bytes / GB)} GB
                          </>
                        )}
                      </td>
                      <td>
                        {evo ? (
                          // Yeni tasarım: olağan durum ("Açık") sakin; yalnız dikkat isteyen durum renkli
                          p.frozen ? (
                            <Badge tone="warning">
                              <Snowflake weight="bold" className="size-3" aria-hidden />
                              Dondurulmuş
                            </Badge>
                          ) : (
                            <Badge tone="muted">Açık</Badge>
                          )
                        ) : p.frozen ? (
                          <Badge tone="warning">Dondurulmuş</Badge>
                        ) : (
                          <Badge tone="success">Açık</Badge>
                        )}
                      </td>
                      <td>
                        <Menu>
                          <MenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`${p.name} işlemleri`}>
                              <MoreHorizontal />
                            </Button>
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem onSelect={() => setEditing(p)}>
                              <Pencil />
                              Ad ve alanı düzenle
                            </MenuItem>
                            <MenuItem onSelect={() => setOwnerFor(p)}>
                              <UserPlus />
                              Sahip ekle
                            </MenuItem>
                            <MenuItem onSelect={() => freeze(p)}>
                              {p.frozen ? <Play /> : <Pause />}
                              {p.frozen ? 'Yeniden aç' : 'Dondur'}
                            </MenuItem>
                            {p.id !== 1 && (
                              <>
                                <MenuSeparator />
                                <MenuItem danger onSelect={() => del(p)}>
                                  <Trash2 />
                                  Projeyi sil
                                </MenuItem>
                              </>
                            )}
                          </MenuContent>
                        </Menu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </Card>

      <Note tone="info" title="Gizlilik">
        Projelerin içeriğini yalnızca üyeleri görür. Tam yedek bütün projeleri içerdiği için sistem yöneticisi teknik olarak her veriye ulaşabilir; bunu proje
        sahiplerine açıkça söyle.
      </Note>

      <AddProject open={adding} onClose={() => setAdding(false)} onDone={load} />
      <EditProject project={editing} onClose={() => setEditing(null)} onDone={load} />
      <AddOwner project={ownerFor} onClose={() => setOwnerFor(null)} onDone={load} />
      {dlg}
    </Page>
  );
}

function AddProject({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName('');
      setOwner('');
      setErr('');
    }
  }, [open]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('project_create', { json: { name: name.trim(), owner: owner.trim() } });
      toast.success(owner.includes('@') ? `${name.trim()} açıldı. Sahibe davet gönderildi.` : `${name.trim()} açıldı.`);
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent
        side="center"
        title="Proje aç"
        description="Proje bir geliştiriciye aittir. Sahip kendi ekibini sonra kendisi ekler."
        className="sm:max-w-[480px]"
      >
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <Field label="Proje adı">
            <Input autoFocus aria-label="Proje adı" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder="Kuzey Adası" />
          </Field>
          <Field label="Sahip">
            <Input aria-label="Sahip" value={owner} onChange={e => setOwner(e.target.value)} placeholder="kullanıcı adı ya da e-posta" autoComplete="off" />
          </Field>
          <p className="-mt-2 text-xs text-muted-foreground">
            Var olan bir hesabın kullanıcı adını yaz. Hesabı yoksa e-postasını yaz: hesap açılır ve şifre belirleme bağlantısı gider.
          </p>
          {err && <p className="text-[13px] text-destructive">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || !owner.trim()}>
              Proje aç
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditProject({ project, onClose, onDone }: { project: Project | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [quota, setQuota] = useState('2');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (project) {
      setName(project.name);
      setQuota(String(Math.round(project.quota_bytes / GB)));
      setErr('');
    }
  }, [project]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setErr('');
    setBusy(true);
    try {
      await api('project_update', { json: { id: project.id, name: name.trim(), quota_gb: Number(quota) } });
      toast.success('Proje kaydedildi.');
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!project} onOpenChange={o => !o && onClose()}>
      <DialogContent side="center" title="Projeyi düzenle" className="sm:max-w-[420px]">
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <Field label="Proje adı">
            <Input aria-label="Proje adı" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
          </Field>
          <Field label="Alan (GB)">
            <Input aria-label="Alan (GB)" type="number" min={1} max={100} step={1} value={quota} onChange={e => setQuota(e.target.value)} />
          </Field>
          {err && <p className="text-[13px] text-destructive">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              Kaydet
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Projeye sahip ekler: tek sahibi ayrılan projeyi kurtarmak için. Hesabı yoksa e-postasına davet gider. */
function AddOwner({ project, onClose, onDone }: { project: Project | null; onClose: () => void; onDone: () => void }) {
  const [who, setWho] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (project) {
      setWho('');
      setErr('');
    }
  }, [project]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setBusy(true);
    setErr('');
    try {
      await api('project_owner_add', { json: { id: project.id, owner: who.trim() } });
      toast.success(`${who.trim()} artık ${project.name} projesinin sahibi.`);
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!project} onOpenChange={o => !o && onClose()}>
      <DialogContent side="center" title="Sahip ekle" description={project ? `${project.name} projesine sahip ekle.` : undefined} className="sm:max-w-[420px]">
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <Field label="Sahip">
            <Input autoFocus value={who} onChange={e => setWho(e.target.value)} placeholder="kullanıcı adı ya da e-posta" autoComplete="off" />
          </Field>
          {err && <p className="text-[13px] text-destructive">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={busy || !who.trim()}>
              Sahip ekle
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

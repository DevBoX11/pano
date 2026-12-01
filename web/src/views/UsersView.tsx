import { useCallback, useEffect, useMemo, useState } from 'react';
import { EvoIcon } from '@/components/ui/evo-icon';
import { Crown as PhCrown, ShieldCheck as PhShieldCheck, User as PhUser, UserPlus as PhUserPlus } from '@phosphor-icons/react';
import { useMotionPrefs } from '@/lib/motion';
import { SEARCH } from '@/components/ui/filter';
import { toast } from 'sonner';
import { KeyRound, Mail, MoreHorizontal, Pencil, Search, Send, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { ago, ROLE_HINT, ROLE_NAMES } from '@/lib/labels';
import { cn, fmtTime } from '@/lib/utils';
import { Metric, MetricStrip } from '@/components/workspace';
import { Page, PageHeader } from '@/components/layout';
import { useConfirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Avatar, Badge, Card, CardHeader, Empty, Note, Segmented, Skeleton } from '@/components/ui/misc';

type Role = 'admin' | 'user';
type User = {
  id: number;
  username: string;
  role: Role;
  totp: boolean;
  created_at: string;
  last_login_at: string | null;
  full_name: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  invited: boolean;
  projects: { id: number; name: string; owner: boolean }[];
};
type Profile = { full_name: string; title: string; phone: string; email: string };
const ROLE_TONE = { admin: 'primary', user: 'muted' } as const;
/** Yeni tasarım: roller sakin (gri rozet), farkı baştaki simge taşır. */
const ROLE_ICON = { admin: PhShieldCheck, user: PhUser } as const;
const ROLES: Role[] = ['admin', 'user'];
const errMsg = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
const blank: Profile = { full_name: '', title: '', phone: '', email: '' };
const profileOf = (u: User): Profile => ({ full_name: u.full_name || '', title: u.title || '', phone: u.phone || '', email: u.email || '' });

export function UsersView() {
  const { me } = useApp();
  const { evo } = useMotionPrefs();
  const [list, setList] = useState<User[] | null>(null);
  const [mailReady, setMailReady] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [pwFor, setPwFor] = useState<User | null>(null);
  const [dlg, ask] = useConfirm();
  const load = useCallback(
    () =>
      api<{ users: User[]; mail_ready: boolean }>('users')
        .then(r => {
          setList(r.users);
          setMailReady(r.mail_ready);
          setErr('');
        })
        .catch(e => setErr(errMsg(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const s = q.toLocaleLowerCase('tr');
    return (list || []).filter(u => !s || [u.username, u.full_name, u.email, u.title, u.phone].join(' ').toLocaleLowerCase('tr').includes(s));
  }, [list, q]);
  const counts = useMemo(
    () => ({ admin: 0, user: 0, ...(list || []).reduce((a, u) => ({ ...a, [u.role]: (a[u.role] || 0) + 1 }), {} as Record<string, number>) }),
    [list],
  );

  const setRole = async (u: User, role: string) => {
    if (role === u.role) return;
    try {
      await api('user_update', { json: { id: u.id, role } });
      toast.success(`${u.full_name || u.username} artık ${ROLE_NAMES[role]}.`);
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const del = (u: User) =>
    ask({
      title: `${u.full_name || u.username} silinsin mi?`,
      danger: true,
      confirm: 'Kullanıcıyı sil',
      password: false,
      desc: 'Hesabı, geçiş anahtarları ve açık oturumları silinir. Panodaki, belgedeki ve görevlerdeki içerik kalır.',
      run: async () => {
        await api('user_delete', { json: { id: u.id } });
        toast.success(`${u.username} silindi.`);
        load();
      },
    });

  return (
    <Page>
      <PageHeader title="Kullanıcılar" desc="Paneldeki bütün hesaplar. Proje yetkilerini her projenin sahibi verir.">
        <Button onClick={() => setAdding(true)}>
          <EvoIcon evo={PhUserPlus} old={UserPlus} />
          Kullanıcı ekle
        </Button>
      </PageHeader>

      {/* Yeni tasarım: iki kişiden az hesapta rol özeti gürültü, gizlenir */}
      <MetricStrip label="Roller" className={cn('sm:grid-cols-2', list && list.length < 2 && 'evo:hidden')}>
        {ROLES.map(r => (
          <Metric key={r} icon={ShieldCheck} label={ROLE_NAMES[r]} value={list ? counts[r] : '–'} hint={ROLE_HINT[r]} />
        ))}
      </MetricStrip>

      {list && !mailReady && (
        <Note tone="info" icon={Mail} title="E-posta gönderimi kapalı">
          Yeni kullanıcılara şifre belirleme bağlantısı göndermek için Sistem ve güncelleme sayfasından e-posta gönderimini ayarla. O zamana kadar şifreleri
          kendin belirleyebilirsin.
        </Note>
      )}

      <Card>
        <CardHeader title="Ekip" sub={list ? `${list.length} kullanıcı` : ' '} icon={Users} tone="teal">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground evo:size-3.5" />
            <Input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Ad, e-posta, görev ara"
              className={cn('h-8 w-56 pl-8', SEARCH)}
              aria-label="Kullanıcı ara"
            />
          </div>
        </CardHeader>
        {err && <p className="px-6 py-4 text-[13px] text-destructive">{err}</p>}
        {!list && !err ? (
          <div className="grid gap-3 p-6">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : list && shown.length === 0 ? (
          <Empty icon={Users} title="Kullanıcı bulunamadı" />
        ) : (
          list && (
            <div className="overflow-x-auto">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Kullanıcı</th>
                    <th>İletişim</th>
                    <th>Rol</th>
                    <th>{evo ? 'İki adım' : '2FA'}</th>
                    <th>Son giriş</th>
                    <th className="w-0" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map(u => {
                    const self = u.id === me.id;
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={u.full_name || u.username} />
                            <div className="grid min-w-0 gap-0.5">
                              <b className="flex items-center gap-2 whitespace-nowrap text-[13.5px] font-semibold text-foreground">
                                {u.full_name || u.username}
                                {self && <span className="text-xs font-normal text-muted-foreground">sen</span>}
                              </b>
                              <span className="whitespace-nowrap text-xs text-muted-foreground">
                                @{u.username}
                                {u.title ? ` · ${u.title}` : ''}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="grid gap-0.5 text-[13px]">
                            {u.email ? (
                              <a className="whitespace-nowrap hover:underline" href={`mailto:${u.email}`}>
                                {u.email}
                              </a>
                            ) : (
                              <span className="text-muted-foreground">E-posta yok</span>
                            )}
                            {u.phone && (
                              <a className="whitespace-nowrap text-xs text-muted-foreground hover:underline" href={`tel:${u.phone.replace(/[^\d+]/g, '')}`}>
                                {u.phone}
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          {evo ? <RoleBadge role={u.role} /> : <Badge tone={ROLE_TONE[u.role] || 'muted'}>{ROLE_NAMES[u.role] || u.role}</Badge>}
                          {u.projects.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {u.projects.map(p =>
                                evo ? (
                                  <Badge key={p.id} tone="muted" className="font-medium" title={p.owner ? `${p.name}: sahip` : `${p.name}: üye`}>
                                    {p.owner && <PhCrown weight="fill" className="size-3" aria-hidden />}
                                    {p.name}
                                    {p.owner && <span className="sr-only"> · sahip</span>}
                                  </Badge>
                                ) : (
                                  <Badge key={p.id} tone={p.owner ? 'info' : 'muted'}>
                                    {p.name}
                                    {p.owner ? ' · sahip' : ''}
                                  </Badge>
                                ),
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          {u.totp ? (
                            <Badge tone="success" dot>
                              Açık
                            </Badge>
                          ) : (
                            <Badge tone="muted">Kapalı</Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {u.last_login_at ? (
                            ago(new Date(u.last_login_at))
                          ) : u.invited ? (
                            <Badge tone="warning" dot>
                              Davet bekliyor
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">hiç girmedi</span>
                          )}
                        </td>
                        <td className="text-right">
                          <Menu>
                            <MenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`${u.username} işlemleri`}>
                                <MoreHorizontal />
                              </Button>
                            </MenuTrigger>
                            <MenuContent>
                              <MenuItem onSelect={() => setEditing(u)}>
                                <Pencil />
                                Bilgileri düzenle
                              </MenuItem>
                              <MenuItem onSelect={() => setPwFor(u)}>
                                <KeyRound />
                                Şifre gönder veya belirle
                              </MenuItem>
                              <MenuSeparator />
                              <MenuLabel>Rol</MenuLabel>
                              <MenuRadioGroup value={u.role} onValueChange={v => setRole(u, v)}>
                                {ROLES.map(r => (
                                  <MenuRadioItem key={r} value={r} disabled={self && r !== 'admin'}>
                                    {ROLE_NAMES[r]}
                                  </MenuRadioItem>
                                ))}
                              </MenuRadioGroup>
                              <MenuSeparator />
                              <MenuItem danger disabled={self} onSelect={() => del(u)}>
                                <Trash2 />
                                Sil
                              </MenuItem>
                            </MenuContent>
                          </Menu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </Card>

      <AddUser open={adding} mailReady={mailReady} onClose={() => setAdding(false)} onDone={load} />
      <EditUser user={editing} self={editing?.id === me.id} onClose={() => setEditing(null)} onDone={load} />
      <PasswordDialog
        user={pwFor}
        mailReady={mailReady}
        onClose={() => setPwFor(null)}
        onDone={load}
        onEdit={u => {
          setPwFor(null);
          setEditing(u);
        }}
      />
      {dlg}
    </Page>
  );
}

/** Yeni tasarım: sistem rolü sakin rozet + baştaki simge (yönetici kalkanla ayrışır). */
function RoleBadge({ role }: { role: Role }) {
  const Icon = ROLE_ICON[role] || PhUser;
  return (
    <Badge tone="muted">
      <Icon weight={role === 'admin' ? 'fill' : 'regular'} className="size-3" aria-hidden />
      {ROLE_NAMES[role] || role}
    </Badge>
  );
}

/** Ad soyad, e-posta, görev, telefon alanları (ekleme ve düzenlemede ortak). */
function ProfileFields({ v, set, emailHint }: { v: Profile; set: (p: Profile) => void; emailHint?: string }) {
  const on = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...v, [k]: e.target.value });
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad soyad">
          <Input value={v.full_name} onChange={on('full_name')} autoComplete="off" placeholder="Ayşe Yılmaz" maxLength={80} />
        </Field>
        <Field label="Görev">
          <Input value={v.title} onChange={on('title')} autoComplete="off" placeholder="Seviye tasarımcısı" maxLength={80} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="E-posta" hint={emailHint}>
          <Input type="email" value={v.email} onChange={on('email')} autoComplete="off" placeholder="ayse@alanadi.com" />
        </Field>
        <Field label="Telefon">
          <Input type="tel" value={v.phone} onChange={on('phone')} autoComplete="off" placeholder="+90 555 123 45 67" maxLength={32} />
        </Field>
      </div>
    </>
  );
}

function AddUser({ open, mailReady, onClose, onDone }: { open: boolean; mailReady: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [role, setRole] = useState<Role>('user');
  const [info, setInfo] = useState<Profile>(blank);
  const [how, setHow] = useState<'invite' | 'manual'>('invite');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName('');
      setPw('');
      setRole('user');
      setInfo(blank);
      setHow(mailReady ? 'invite' : 'manual');
      setErr('');
    }
  }, [open, mailReady]);
  const invite = how === 'invite';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('user_add', { json: { username: name.trim(), role, invite, ...(invite ? {} : { password: pw }), ...info } });
      toast.success(
        invite
          ? `${name.trim()} eklendi. Şifre belirleme bağlantısı ${info.email.trim()} adresine gönderildi.`
          : `${name.trim()} eklendi. Şifresini ona güvenli bir yoldan ilet.`,
      );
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
      <DialogContent side="center" title="Kullanıcı ekle" description="Kişinin bilgilerini yaz, şifresini nasıl alacağını seç." className="sm:max-w-[560px]">
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Kullanıcı adı">
              <Input autoFocus autoComplete="off" value={name} onChange={e => setName(e.target.value)} placeholder="ayse" />
            </Field>
            <Field label="Rol">
              <NativeSelect value={role} onChange={e => setRole(e.target.value as Role)}>
                {ROLES.map(r => (
                  <option key={r} value={r}>
                    {ROLE_NAMES[r]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">Kullanıcı adı 3-32 karakter: harf, rakam, nokta, tire. {ROLE_HINT[role]}</p>
          <ProfileFields v={info} set={setInfo} emailHint={invite ? 'Bağlantı bu adrese gider' : undefined} />

          <div className="grid gap-2 rounded-[10px] bg-foreground/[.035] p-4 dark:bg-white/[.05]">
            <span className="text-[13px] font-semibold">Şifre</span>
            <Segmented
              value={how}
              onChange={setHow}
              options={[
                ['invite', 'E-postayla bağlantı gönder'],
                ['manual', 'Şifreyi ben belirleyeceğim'],
              ]}
            />
            {invite ? (
              mailReady ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Kişiye 3 gün geçerli bir bağlantı gider; şifresini kendisi belirler. Şifre kimseye, sana bile görünmez. Önerilen yol budur.
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-destructive">
                  E-posta gönderimi ayarlı değil. Sistem ve güncelleme sayfasından ayarla ya da şifreyi kendin belirle.
                </p>
              )
            ) : (
              <>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={pw}
                  onChange={e => setPw(e.target.value)}
                  placeholder="En az 10 karakter"
                  aria-label="Şifre"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Şifreyi kişiye yüz yüze ya da güvendiğin bir yoldan ilet. İlk girişten sonra Hesabım sayfasından değiştirebilir.
                </p>
              </>
            )}
          </div>

          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" busy={busy} disabled={!name.trim() || (invite ? !mailReady || !info.email.trim() : !pw)}>
              {invite ? (
                <>
                  <Send />
                  Ekle ve bağlantı gönder
                </>
              ) : (
                <>
                  <UserPlus />
                  Ekle
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditUser({ user, self, onClose, onDone }: { user: User | null; self: boolean; onClose: () => void; onDone: () => void }) {
  const [info, setInfo] = useState<Profile>(blank);
  const [role, setRole] = useState<Role>('user');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (user) {
      setInfo(profileOf(user));
      setRole(user.role);
      setErr('');
    }
  }, [user]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErr('');
    setBusy(true);
    try {
      await api('user_update', { json: { id: user.id, ...info, ...(role !== user.role ? { role } : {}) } });
      toast.success(`${info.full_name.trim() || user.username} güncellendi.`);
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!user} onOpenChange={o => !o && onClose()}>
      <DialogContent
        side="center"
        title="Bilgileri düzenle"
        description={user ? `@${user.username} · ${user.created_at ? 'eklenme ' + fmtTime.format(new Date(user.created_at)) : ''}` : ''}
        className="sm:max-w-[560px]"
      >
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <ProfileFields v={info} set={setInfo} emailHint="Şifre bağlantıları ve güvenlik uyarıları bu adrese gider" />
          <Field label="Rol">
            <NativeSelect value={role} disabled={self} onChange={e => setRole(e.target.value as Role)}>
              {ROLES.map(r => (
                <option key={r} value={r}>
                  {ROLE_NAMES[r]} · {ROLE_HINT[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {self && <p className="-mt-2 text-xs text-muted-foreground">Kendi rolünü değiştiremezsin.</p>}
          {user && user.email && info.email.trim().toLowerCase() !== user.email && (
            <p className="-mt-1 text-xs text-muted-foreground">Adres değişince eski adrese de haber verilir.</p>
          )}
          {err && (
            <p className="text-[13px] text-destructive" role="alert">
              {err}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" busy={busy}>
              Kaydet
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Şifre ekranı: kişiye e-postayla şifre belirleme bağlantısı gönder ya da şifreyi elle belirle. */
function PasswordDialog({
  user,
  mailReady,
  onClose,
  onDone,
  onEdit,
}: {
  user: User | null;
  mailReady: boolean;
  onClose: () => void;
  onDone: () => void;
  onEdit: (u: User) => void;
}) {
  const [tab, setTab] = useState<'link' | 'manual'>('link');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (user) {
      setPw('');
      setErr('');
      setTab(mailReady && user.email ? 'link' : 'manual');
    }
  }, [user, mailReady]);
  const send = async () => {
    if (!user) return;
    setErr('');
    setBusy(true);
    try {
      const r = await api<{ email: string }>('user_send_link', { json: { id: user.id } });
      toast.success(`Bağlantı gönderildi: ${r.email}`);
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  const manual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErr('');
    setBusy(true);
    try {
      await api('user_update', { json: { id: user.id, password: pw } });
      toast.success(`${user.full_name || user.username} için yeni şifre ayarlandı.`);
      onClose();
      onDone();
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!user} onOpenChange={o => !o && onClose()}>
      <DialogContent side="center" title="Şifre" description={user ? `${user.full_name || user.username} (@${user.username})` : ''}>
        <div className="grid gap-4 pb-1">
          <Segmented
            value={tab}
            onChange={v => {
              setTab(v);
              setErr('');
            }}
            options={[
              ['link', 'Bağlantı gönder'],
              ['manual', 'Elle belirle'],
            ]}
          />
          {tab === 'link' ? (
            <div className="grid gap-3">
              {!mailReady ? (
                <Note tone="warning" icon={Mail} title="E-posta gönderimi ayarlı değil">
                  Sistem ve güncelleme sayfasından e-posta gönderimini ayarla ya da şifreyi elle belirle.
                </Note>
              ) : !user?.email ? (
                <Note tone="warning" icon={Mail} title="Bu kullanıcının e-posta adresi yok">
                  Bağlantı göndermek için önce adresini ekle.{' '}
                  <button type="button" className="font-semibold underline" onClick={() => user && onEdit(user)}>
                    Bilgileri düzenle
                  </button>
                </Note>
              ) : (
                <>
                  <div className="flex items-center gap-3 rounded-[10px] bg-foreground/[.035] p-4 dark:bg-white/[.05]">
                    <Mail className="size-5 shrink-0 text-primary" />
                    <div className="grid min-w-0 gap-0.5">
                      <span className="text-xs text-muted-foreground">Gönderilecek adres</span>
                      <b className="truncate text-[14px] font-semibold">{user.email}</b>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Kişiye 3 gün geçerli, tek kullanımlık bir bağlantı gider; yeni şifresini kendisi belirler. Şifre e-postada yazmaz. Yeni şifreyi belirleyene
                    kadar eski şifresi çalışmaya devam eder.
                  </p>
                </>
              )}
              {err && (
                <p className="text-[13px] text-destructive" role="alert">
                  {err}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={onClose}>
                  Vazgeç
                </Button>
                <Button busy={busy} disabled={!mailReady || !user?.email} onClick={send}>
                  <Send />
                  Bağlantıyı gönder
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={manual} className="grid gap-3">
              <Field label="Yeni şifre">
                <Input type="password" autoFocus autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} placeholder="En az 10 karakter" />
              </Field>
              <p className="text-xs leading-relaxed text-muted-foreground">
                İki adımlı doğrulaması ve geçiş anahtarları da sıfırlanır, açık oturumları kapanır. Şifreyi kişiye güvendiğin bir yoldan ilet.
              </p>
              {err && (
                <p className="text-[13px] text-destructive" role="alert">
                  {err}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={onClose}>
                  Vazgeç
                </Button>
                <Button type="submit" busy={busy} disabled={!pw}>
                  <KeyRound />
                  Şifreyi ayarla
                </Button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

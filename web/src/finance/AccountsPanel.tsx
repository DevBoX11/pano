import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DotsThree, Eye, EyeSlash, ListMagnifyingGlass, PencilSimple, Plus, Trash, TreeStructure } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu';
import { Badge, Card, CardHeader, Note } from '@/components/ui/misc';
import { AccountIcon, ICON_KEYS, ICONS, TYPE_TONE } from './parts';
import { balance, depth, hasChildren, money, parentCode, TYPE_NAMES, TYPE_ORDER, type Account, type AccountType, type FinData } from './model';

const errText = (e: any) => (e?.message === 'auth' ? '' : e?.message || String(e));
const TYPE_HINT: Record<AccountType, string> = {
  asset: '1xx · Kasa, banka, alacaklar',
  liability: '3xx · Kredi kartı, satıcılar, vergiler',
  equity: '5xx · Sermaye',
  income: '6xx · Satış ve diğer gelirler',
  expense: '6xx-7xx · Proje ve genel giderler',
};

/** Bir üst hesabın altına eklenecek ilk boş kod: 750 → 750.05 */
function nextChild(accounts: Account[], parent: string) {
  const used = accounts.filter(a => parentCode(a.code) === parent).map(a => Number(a.code.slice(parent.length + 1)));
  return `${parent}.${String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0')}`;
}

export function AccountsPanel({
  data,
  isAdmin,
  onChanged,
  onFilter,
}: {
  data: FinData;
  isAdmin: boolean;
  onChanged: () => void;
  onFilter: (code: string) => void;
}) {
  const [edit, setEdit] = useState<{ account: Account | null; parent?: string } | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [dlg, ask] = useConfirm();
  const used = useMemo(() => new Set(data.entries.flatMap(e => [e.account_code, e.pay_code])), [data.entries]);
  const closed = data.accounts.filter(a => !a.active).length;

  const toggle = async (a: Account) => {
    try {
      await api('fin_account_save', { json: { code: a.code, name: a.name, icon: a.icon, note: a.note, active: !a.active } });
      toast.success(a.active ? `${a.code} kapatıldı; yeni kayıtlarda görünmez.` : `${a.code} yeniden açıldı.`);
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  };
  const remove = (a: Account) =>
    ask({
      title: `${a.code} ${a.name} silinsin mi?`,
      danger: true,
      confirm: 'Hesabı sil',
      password: false,
      desc: 'Bu hesapta hiç kayıt yok; silinince hesap planından kalkar.',
      run: async () => {
        await api('fin_account_delete', { json: { code: a.code } });
        toast.success('Hesap silindi.');
        onChanged();
      },
    });

  return (
    <>
      {!isAdmin && <Note tone="info">Hesap planını yalnızca yöneticiler değiştirebilir. Bir hesaba basınca o hesabın kayıtları açılır.</Note>}
      <div className="grid gap-5 xl:grid-cols-2">
        {TYPE_ORDER.map(t => {
          const list = data.accounts.filter(a => a.type === t && (showClosed || a.active));
          const roots = data.accounts.filter(a => a.type === t && !parentCode(a.code));
          const total = roots.reduce((s, a) => s + balance(data.accounts, a.code), 0);
          return (
            <Card key={t} className={cn(t === 'expense' && 'xl:row-span-2')}>
              <CardHeader
                title={TYPE_NAMES[t]}
                sub={TYPE_HINT[t]}
                icon={TreeStructure}
                tone={({ asset: 'info', liability: 'orange', equity: 'primary', income: 'success', expense: 'pink' } as const)[t]}
              >
                <span className="text-[15px] font-semibold tabular-nums">{money(total)}</span>
              </CardHeader>
              <ul className="grid pb-2">
                {list.map(a => {
                  const kids = hasChildren(data.accounts, a.code),
                    bal = balance(data.accounts, a.code),
                    lvl = depth(a.code);
                  return (
                    <li
                      key={a.code}
                      className={cn('group flex items-center gap-3 py-2 pr-4 transition-colors hover:bg-foreground/[.03] lg:pr-5', !a.active && 'opacity-50')}
                      style={{ paddingLeft: 20 + lvl * 26 }}
                    >
                      <button
                        type="button"
                        onClick={() => onFilter(a.code)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        title="Bu hesabın kayıtlarını göster"
                      >
                        <AccountIcon icon={a.icon} type={a.type} size={lvl ? 'sm' : 'md'} />
                        <span className="grid min-w-0 gap-0.5">
                          <span className="flex items-center gap-2 truncate text-[13.5px]">
                            <b className="font-semibold tabular-nums">{a.code}</b>
                            <span className={cn('truncate', kids ? 'font-semibold' : 'text-foreground')}>{a.name}</span>
                            {!a.active && <Badge tone="muted">Kapalı</Badge>}
                          </span>
                          {a.note && <span className="truncate text-[11.5px] text-muted-foreground">{a.note}</span>}
                        </span>
                      </button>
                      <span
                        className={cn(
                          'shrink-0 text-[13px] tabular-nums',
                          bal === 0 ? 'text-muted-foreground/60' : bal < 0 ? 'text-destructive' : 'text-foreground',
                          kids && 'font-semibold',
                        )}
                      >
                        {money(bal)}
                      </span>
                      {isAdmin && (
                        <Menu>
                          <MenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`${a.code} işlemleri`} className="shrink-0 opacity-60 group-hover:opacity-100">
                              <DotsThree weight="bold" />
                            </Button>
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem onSelect={() => onFilter(a.code)}>
                              <ListMagnifyingGlass />
                              Kayıtlarını göster
                            </MenuItem>
                            <MenuItem onSelect={() => setEdit({ account: a })}>
                              <PencilSimple />
                              Düzenle
                            </MenuItem>
                            {lvl < 2 && (
                              <MenuItem onSelect={() => setEdit({ account: null, parent: a.code })}>
                                <Plus />
                                Alt hesap ekle
                              </MenuItem>
                            )}
                            <MenuSeparator />
                            <MenuItem onSelect={() => toggle(a)}>
                              {a.active ? (
                                <>
                                  <EyeSlash />
                                  Hesabı kapat
                                </>
                              ) : (
                                <>
                                  <Eye />
                                  Yeniden aç
                                </>
                              )}
                            </MenuItem>
                            {!a.system && (
                              <MenuItem danger disabled={used.has(a.code) || kids} onSelect={() => remove(a)}>
                                <Trash />
                                Sil
                              </MenuItem>
                            )}
                          </MenuContent>
                        </Menu>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {isAdmin && (
          <Button onClick={() => setEdit({ account: null })}>
            <Plus weight="bold" />
            Hesap ekle
          </Button>
        )}
        {closed > 0 && (
          <Button variant="ghost" onClick={() => setShowClosed(v => !v)}>
            {showClosed ? 'Kapalı hesapları gizle' : `Kapalı hesapları göster (${closed})`}
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          Kodlar Tekdüzen Hesap Planı'na uygundur; alt hesaplar stüdyoya özeldir. Muhasebecinle birlikte gözden geçirmen iyi olur.
        </p>
      </div>
      {edit && <AccountDialog data={data} account={edit.account} parent={edit.parent} onClose={() => setEdit(null)} onSaved={onChanged} />}
      {dlg}
    </>
  );
}

function AccountDialog({
  data,
  account,
  parent,
  onClose,
  onSaved,
}: {
  data: FinData;
  account: Account | null;
  parent?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(account?.code || (parent ? nextChild(data.accounts, parent) : ''));
  const [name, setName] = useState(account?.name || '');
  const [note, setNote] = useState(account?.note || '');
  const parentAcc = data.accounts.find(a => a.code === (account ? parentCode(account.code) : parentCode(code)));
  const [type, setType] = useState<AccountType>(account?.type || parentAcc?.type || 'expense');
  const [icon, setIcon] = useState<string | null>(account?.icon || parentAcc?.icon || null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!account && parentAcc) {
      setType(parentAcc.type);
    }
  }, [parentAcc, account]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('fin_account_save', {
        json: { code: code.trim(), name: name.trim(), type, icon, note: note.trim(), ...(account ? { active: account.active } : {}) },
      });
      toast.success(account ? 'Hesap güncellendi.' : `${code} ${name} eklendi.`);
      onSaved();
      onClose();
    } catch (x) {
      setErr(errText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent
        side="center"
        title={account ? `${account.code} hesabını düzenle` : 'Hesap ekle'}
        className="sm:max-w-[520px]"
        description={
          account ? 'Kod ve tür değişmez; ad, simge ve açıklama değişebilir.' : 'Alt hesap için üst hesabın kodunun sonuna nokta ve numara ekle (ör. 750.05).'
        }
      >
        <form onSubmit={submit} className="grid gap-4 pb-1">
          <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
            <Field label="Hesap kodu">
              <Input
                value={code}
                disabled={!!account}
                autoFocus={!account && !parent}
                onChange={e => setCode(e.target.value)}
                placeholder="750.05"
                className="tabular-nums"
              />
            </Field>
            <Field label="Hesap adı">
              <Input value={name} autoFocus={!!account || !!parent} maxLength={80} onChange={e => setName(e.target.value)} placeholder="Ses ve müzik" />
            </Field>
          </div>
          {parentAcc && !account && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Üst hesap: {parentAcc.code} {parentAcc.name} ({TYPE_NAMES[parentAcc.type]}).
            </p>
          )}
          {!account && !parentAcc && (
            <Field label="Tür">
              <NativeSelect value={type} onChange={e => setType(e.target.value as AccountType)}>
                {TYPE_ORDER.map(t => (
                  <option key={t} value={t}>
                    {TYPE_NAMES[t]} ({TYPE_HINT[t]})
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Açıklama">
            <Input value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="Bu hesaba neler yazılır?" />
          </Field>
          <Field label="Simge">
            <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-11" role="radiogroup" aria-label="Simge">
              {ICON_KEYS.map(k => {
                const I = ICONS[k],
                  on = icon === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={k}
                    onClick={() => setIcon(k)}
                    className={cn(
                      'grid aspect-square place-items-center rounded-[10px] transition-colors',
                      on
                        ? TYPE_TONE[type] + ' ring-2 ring-current'
                        : 'bg-foreground/[.04] text-muted-foreground hover:bg-foreground/[.08] hover:text-foreground dark:bg-white/[.06]',
                    )}
                  >
                    <I weight={on ? 'fill' : 'regular'} className="size-[18px]" />
                  </button>
                );
              })}
            </div>
          </Field>
          {err && <Note tone="danger">{err}</Note>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" busy={busy} disabled={!code.trim() || !name.trim()}>
              {account ? 'Kaydet' : 'Hesabı ekle'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Ask = {
  title: string;
  desc?: React.ReactNode;
  confirm: string;
  danger?: boolean;
  /** Şifre sorulsun mu (varsayılan evet). */
  password?: boolean;
  /** Onaylanınca çalışır; hata fırlatırsa pencere açık kalır ve hata gösterilir. */
  run: (password: string) => Promise<void>;
};

/** Önemli işlemler için onay penceresi: gerekirse panel şifresini ister, sunucu hatasını pencerede gösterir. */
export function useConfirm(): [React.ReactNode, (a: Ask) => void] {
  const [a, setA] = React.useState<Ask | null>(null);
  const [pw, setPw] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const ask = React.useCallback((x: Ask) => {
    setA(x);
    setPw('');
    setErr('');
    setBusy(false);
  }, []);
  const needPw = a?.password !== false;
  const go = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!a || busy) return;
    if (needPw && !pw) {
      setErr('Onaylamak için panel şifreni yaz.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await a.run(pw);
      setA(null);
    } catch (x: any) {
      if (x?.message !== 'auth') setErr(x?.message || String(x));
    } finally {
      setBusy(false);
      setPw('');
    }
  };
  const node = (
    <D.Root
      open={!!a}
      onOpenChange={o => {
        if (!o && !busy) setA(null);
      }}
    >
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/20 data-[state=open]:animate-fade-in dark:bg-black/45" />
        <D.Content className="lg lg-thick fixed inset-x-0 top-[18vh] z-50 mx-auto w-[min(440px,calc(100vw-24px))] rounded-[14px] text-popover-foreground outline-none data-[state=open]:animate-pop-in">
          {a && (
            <form onSubmit={go} className="grid gap-4 p-6">
              <div className="flex gap-4">
                <span
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-full',
                    a.danger ? 'bg-destructive text-white' : 'bg-primary text-primary-foreground',
                  )}
                >
                  {a.danger ? <TriangleAlert className="size-5" /> : <KeyRound className="size-5" />}
                </span>
                <div className="grid gap-1.5 pt-0.5">
                  <D.Title className="text-base font-semibold">{a.title}</D.Title>
                  <D.Description asChild>
                    <div className="text-[13px] leading-relaxed text-muted-foreground">{a.desc || 'Devam etmek için panel şifreni yaz.'}</div>
                  </D.Description>
                </div>
              </div>
              {needPw && (
                <Input
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  placeholder="Panel şifren"
                  aria-label="Panel şifren"
                  value={pw}
                  onChange={e => setPw(e.target.value)}
                />
              )}
              {err && (
                <p className="rounded-md bg-destructive/[.07] px-3 py-2 text-[13px] text-destructive" role="alert">
                  {err}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <D.Close asChild>
                  <Button variant="outline" disabled={busy}>
                    Vazgeç
                  </Button>
                </D.Close>
                <Button type="submit" variant={a.danger ? 'destructive' : 'default'} busy={busy} autoFocus={!needPw}>
                  {a.confirm}
                </Button>
              </div>
            </form>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return [node, ask];
}

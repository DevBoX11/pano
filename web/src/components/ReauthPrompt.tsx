import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { ShieldCheck } from 'lucide-react';
import { api, setReauthHandler } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Sunucu "şifreni yeniden doğrula" dediğinde açılan pencere. 10 dakika boyunca tekrar sorulmaz. */
export function ReauthPrompt() {
  const [open, setOpen] = React.useState(false);
  const [pw, setPw] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const done = React.useRef<((ok: boolean) => void) | null>(null);
  React.useEffect(() => {
    setReauthHandler(
      () =>
        new Promise<boolean>(resolve => {
          done.current?.(false);
          done.current = resolve;
          setPw('');
          setErr('');
          setOpen(true);
        }),
    );
    return () => setReauthHandler(null);
  }, []);
  const finish = (ok: boolean) => {
    setOpen(false);
    const d = done.current;
    done.current = null;
    d?.(ok);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) {
      setErr('Panel şifreni yaz.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await api('reauth', { json: { password: pw } });
      finish(true);
    } catch (x: any) {
      if (x?.message !== 'auth') setErr(x?.message || String(x));
    } finally {
      setBusy(false);
      setPw('');
    }
  };
  return (
    <D.Root
      open={open}
      onOpenChange={o => {
        if (!o && !busy) finish(false);
      }}
    >
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-black/20 data-[state=open]:animate-fade-in dark:bg-black/45" />
        <D.Content className="lg lg-thick fixed inset-x-0 top-[18vh] z-[60] mx-auto w-[min(420px,calc(100vw-24px))] rounded-[14px] text-popover-foreground outline-none data-[state=open]:animate-pop-in">
          <form onSubmit={submit} className="grid gap-4 p-6">
            <div className="flex gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                <ShieldCheck className="size-5" />
              </span>
              <div className="grid gap-1.5 pt-0.5">
                <D.Title className="text-base font-semibold">Şifreni doğrula</D.Title>
                <D.Description className="text-[13px] leading-relaxed text-muted-foreground">
                  Bu önemli bir işlem. Güvenlik için panel şifreni bir kez daha yaz; 10 dakika boyunca tekrar sorulmaz.
                </D.Description>
              </div>
            </div>
            <Input
              type="password"
              autoFocus
              autoComplete="current-password"
              placeholder="Panel şifren"
              aria-label="Panel şifren"
              value={pw}
              onChange={e => setPw(e.target.value)}
            />
            {err && (
              <p className="rounded-md bg-destructive/[.07] px-3 py-2 text-[13px] text-destructive" role="alert">
                {err}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => finish(false)}>
                Vazgeç
              </Button>
              <Button type="submit" busy={busy}>
                Doğrula ve devam et
              </Button>
            </div>
          </form>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

import { Component, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';

/** Hata kartı: ne olduğunu gösterir ve yeniden denemeyi sunar. */
export function ErrorState({ title, message, onRetry }: { title: string; message?: string; onRetry?: () => void }) {
  return (
    <div className="grid h-full place-items-center p-6">
      <Card className="grid max-w-md gap-4 p-7 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-[8px] bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </span>
        <div className="grid gap-1.5">
          <h2 className="text-xl font-semibold">{title}</h2>
          {message && (
            <pre className="whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-left font-mono text-xs text-muted-foreground">{message}</pre>
          )}
          <p className="text-sm text-muted-foreground">Verilerin güvende. Sayfayı yenilemek çoğu zaman yeter.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onRetry || (() => location.reload())}>
            <RefreshCw />
            Tekrar dene
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Arayüzde beklenmeyen bir hata olursa beyaz sayfa yerine hata kartı gösterir. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('Panel:', error);
  }
  render() {
    if (this.state.error) return <ErrorState title="Panelde bir hata oluştu" message={String(this.state.error.message || this.state.error)} />;
    return this.props.children;
  }
}

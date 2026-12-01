import { ArrowClockwise } from '@phosphor-icons/react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/menu';
import { useMotionPrefs } from '@/lib/motion';

/**
 * Sayfa başlığındaki "Yenile": ?evo=1 iken yalnız simge (az kullanılan eylem; ad ipucunda ve ekran okuyucuda),
 * kapalıyken eski yazılı düğme. Başlık eylem kuralı: docs/DESIGN.md "Sayfa içi düzen".
 */
export function RefreshButton({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  const { evo } = useMotionPrefs();
  if (!evo)
    return (
      <Button variant="outline" onClick={onClick} busy={busy}>
        <RefreshCw />
        Yenile
      </Button>
    );
  return (
    <Tip label="Yenile">
      <Button variant="ghost" size="icon" aria-label="Yenile" onClick={onClick} busy={busy}>
        {!busy && <ArrowClockwise weight="bold" />}
      </Button>
    </Tip>
  );
}

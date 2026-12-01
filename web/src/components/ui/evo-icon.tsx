import type * as React from 'react';
import { useMotionPrefs } from '@/lib/motion';

/**
 * Tek simge kütüphanesi geçişi: ?evo=1 iken Phosphor (kenar çubuğuyla aynı), kapalıyken eski simge.
 * Yayılım onaylanınca eski simgeler silinir ve bu yardımcı kalkar.
 */
export function EvoIcon({ evo: E, old: O, ...p }: { evo: React.ElementType; old: React.ElementType } & Record<string, unknown>) {
  const { evo } = useMotionPrefs();
  const C = evo ? E : O;
  return <C {...p} />;
}

import { cn } from '@/lib/utils';

/**
 * Sayfa içi süzgeç ve seçim dili (?evo=1): bütün sayfalarda aynı çip, arama kutusu ve seçili öğe.
 * docs/DESIGN.md "Sayfa içi düzen". Eski görünüm (bayrak kapalı) sayfaların kendi sınıflarıyla kalır.
 */
const CHIP =
  'evo:h-7 evo:rounded-full evo:px-3 evo:text-[12.5px] evo:font-medium evo:transition-[background-color,color,transform] evo:duration-[var(--dur-press)] evo:ease-[ease] evo:active:scale-[.97]';
const CHIP_OFF =
  'evo:bg-foreground/[.055] evo:text-secondary-foreground evo:shadow-none evo:[@media(hover:hover)]:hover:bg-foreground/[.09] evodark:bg-white/[.08]';
const CHIP_ON = 'evo:bg-primary/[.13] evo:text-accent-foreground evo:shadow-[inset_0_0_0_.5px_hsl(var(--primary)/.3)] evodark:bg-primary/[.24]';

/** Süzgeç çipi (aç/kapa). */
export const chip = (active: boolean) => cn(CHIP, active ? CHIP_ON : CHIP_OFF);

/** Listede seçili öğe (bölüm listesi, kilometre taşı, yan liste): vurgu renginde hafif ton. */
export const selected = (active: boolean) =>
  active ? 'evo:bg-primary/[.12] evo:text-accent-foreground evodark:bg-primary/[.22]' : 'evo:[@media(hover:hover)]:hover:bg-foreground/[.05]';

/** Arama kutusu: kapsül, gömülü cam. */
export const SEARCH =
  'evo:h-7 evo:rounded-full evo:border-transparent evo:bg-foreground/[.055] evo:shadow-[inset_0_0_0_.5px_hsl(var(--foreground)/.07)] evodark:bg-white/[.08]';

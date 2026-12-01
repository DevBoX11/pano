import * as React from 'react';
import * as M from '@radix-ui/react-dropdown-menu';
import * as T from '@radix-ui/react-tooltip';
import * as P from '@radix-ui/react-popover';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Menüler ve açılır kutular kalın camdandır; açıldıkları düğmeden büyüyerek belirir. */
const ITEM =
  'flex cursor-default select-none items-center gap-2 rounded-[6px] px-2 py-[5px] text-[13px] coarse:py-2 outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-primary data-[highlighted]:text-primary-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground data-[highlighted]:[&_svg]:text-primary-foreground data-[highlighted]:[&_kbd]:bg-white/20 data-[highlighted]:[&_kbd]:text-primary-foreground';

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export function MenuContent({ className, align = 'end', ...props }: React.ComponentPropsWithoutRef<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={8}
        className={cn(
          'lg lg-thick z-50 min-w-[210px] origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-[12px] p-1 text-popover-foreground data-[state=open]:animate-pop-in mat-overlay evo:data-[state=open]:animate-evo-menu-in evo:data-[state=closed]:animate-evo-menu-out',
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}
export function MenuItem({ className, danger, ...props }: React.ComponentPropsWithoutRef<typeof M.Item> & { danger?: boolean }) {
  return (
    <M.Item
      className={cn(ITEM, danger && 'text-destructive data-[highlighted]:bg-destructive data-[highlighted]:text-white [&_svg]:text-destructive', className)}
      {...props}
    />
  );
}
export function MenuLabel({ className, ...props }: React.ComponentPropsWithoutRef<typeof M.Label>) {
  return <M.Label className={cn('px-2 pb-0.5 pt-1.5 text-[11.5px] font-medium text-muted-foreground', className)} {...props} />;
}
export function MenuSeparator() {
  return <M.Separator className="mx-2 my-1 h-px bg-foreground/[.08]" />;
}
export const MenuRadioGroup = M.RadioGroup;
export function MenuRadioItem({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof M.RadioItem>) {
  return (
    <M.RadioItem className={cn(ITEM, className)} {...props}>
      {children}
      <span className="ml-auto grid size-4 place-items-center">
        <M.ItemIndicator>
          <Check className="!size-3.5 !text-current" strokeWidth={3} />
        </M.ItemIndicator>
      </span>
    </M.RadioItem>
  );
}

export const TooltipProvider = T.Provider;
export function Tip({
  label,
  children,
  side = 'bottom',
}: {
  label: React.ReactNode;
  children: React.ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <T.Root delayDuration={400}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={8}
          className="lg lg-thick z-50 rounded-[7px] px-2 py-1 text-[11.5px] font-medium text-foreground data-[state=delayed-open]:animate-fade-in mat-overlay evo:data-[state=delayed-open]:animate-evo-tip-in evo:data-[state=instant-open]:animate-none evo:data-[state=closed]:animate-evo-tip-out"
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export function PopoverContent({ className, align = 'end', ...props }: React.ComponentPropsWithoutRef<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={10}
        className={cn(
          'lg lg-thick z-50 w-[348px] max-w-[calc(100vw-24px)] origin-[var(--radix-popover-content-transform-origin)] rounded-[12px] text-popover-foreground outline-none data-[state=open]:animate-pop-in mat-overlay evo:data-[state=open]:animate-evo-menu-in evo:data-[state=closed]:animate-evo-menu-out',
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
export function MenuCheckboxItem({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof M.CheckboxItem>) {
  return (
    <M.CheckboxItem className={cn(ITEM, className)} {...props}>
      {children}
      <span className="ml-auto grid size-4 place-items-center">
        <M.ItemIndicator>
          <Check className="!size-3.5 !text-current" strokeWidth={3} />
        </M.ItemIndicator>
      </span>
    </M.CheckboxItem>
  );
}

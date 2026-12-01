import * as React from 'react';
import { cn } from '@/lib/utils';

/** Alanlar dolgulu ve kenarlıksızdır; odaklanınca aydınlanır ve vurgu renginde halka alır. */
export const FIELD =
  'w-full rounded-[7px] border border-transparent bg-foreground/[.055] px-2.5 text-[13px] coarse:rounded-[11px] coarse:px-3.5 transition-[background-color,box-shadow,border-color] duration-200 placeholder:text-muted-foreground/80 hover:bg-foreground/[.075] focus-visible:border-ring/50 focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-ring/15 disabled:opacity-50 dark:bg-white/[.08] dark:hover:bg-white/[.11] dark:focus-visible:bg-white/[.06]';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn('flex h-7 coarse:h-10', FIELD, className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn('flex py-1.5 leading-relaxed', FIELD, className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function NativeSelect({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn('h-7 coarse:h-10', FIELD, className)} {...props} />;
}

function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-[13px] font-medium text-secondary-foreground', className)} {...props} />;
}

export function Field({ label, hint, children, className }: { label: React.ReactNode; hint?: string; children: React.ReactNode; className?: string }) {
  // Etiket tek girdiye bağlanır (ekran okuyucu ve etikete tıklama): girdinin kendi id'si varsa o kullanılır
  const auto = React.useId();
  const only = React.Children.count(children) === 1 && React.isValidElement<{ id?: string }>(children) ? children : null;
  const id = only ? only.props.id || auto : undefined;
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {only ? React.cloneElement(only, { id }) : children}
      {hint && <span className="text-[11.5px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

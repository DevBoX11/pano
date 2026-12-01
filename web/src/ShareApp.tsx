import { AppMark } from '@/components/brand';
import { APP_NAME } from '@/lib/api';
import { BoardScreen } from '@/board/BoardScreen';
import { useTheme } from '@/lib/theme';

/** Paylaşım bağlantısıyla gelen ziyaretçi: yalnızca pano, salt okunur, giriş gerekmez. */
export function ShareApp({ token }: { token: string }) {
  useTheme();
  return (
    <div className="relative h-full">
      <div aria-hidden className="ambient" />
      <BoardScreen readOnly share={token} />
      <header className="lg pointer-events-auto absolute left-3 top-3 z-10 flex h-12 items-center gap-2.5 rounded-full pl-1.5 pr-4 sm:left-4 sm:top-4">
        <AppMark className="size-8 rounded-full text-[15px]" />
        <span className="text-[15px] font-semibold tracking-[-0.01em]">{APP_NAME}</span>
      </header>
    </div>
  );
}

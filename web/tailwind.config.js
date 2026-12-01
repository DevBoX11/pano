/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'SF Pro Display', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Display', 'Inter', 'system-ui', 'sans-serif'],
        brand: ['Fredoka', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))', fg: 'hsl(var(--destructive-fg))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        success: { DEFAULT: 'hsl(var(--success))', fg: 'hsl(var(--success-fg))' },
        warning: { DEFAULT: 'hsl(var(--warning))', fg: 'hsl(var(--warning-fg))' },
        info: { DEFAULT: 'hsl(var(--info))', fg: 'hsl(var(--info-fg))' },
        pink: 'hsl(var(--pink))',
        teal: 'hsl(var(--teal))',
        orange: 'hsl(var(--orange))',
        sidebar: 'hsl(var(--sidebar))',
      },
      borderRadius: { xl: 'calc(var(--radius) + 4px)', lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      boxShadow: {
        card: '0 0 0 .5px hsl(var(--shadow) / .06), 0 1px 2px hsl(var(--shadow) / .04), 0 6px 20px -8px hsl(var(--shadow) / .08)',
        soft: '0 0 0 .5px hsl(var(--shadow) / .08), 0 2px 6px hsl(var(--shadow) / .05), 0 14px 32px -12px hsl(var(--shadow) / .16)',
        lift: '0 0 0 .5px hsl(var(--shadow) / .1), 0 8px 20px hsl(var(--shadow) / .08), 0 30px 60px -20px hsl(var(--shadow) / .3)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-in-right': { from: { transform: 'translateX(36px) scale(.98)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        'slide-in-left': { from: { transform: 'translateX(-24px)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        'sheet-up': { from: { transform: 'translateY(40px) scale(.97)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        // Cam yüzeyler küçükten büyüyerek ve netleşerek belirir
        'pop-in': { from: { transform: 'scale(.93)', opacity: '0', filter: 'blur(5px)' }, to: { transform: 'none', opacity: '1', filter: 'blur(0)' } },
        // Yeni tasarım sistemi (?evo=1): yalnız transform ve opaklık, scale(0)'dan değil (docs/MOTION.md)
        'evo-pop': { from: { transform: 'scale(.9)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        // Katmanlar (başlık 5): malzeme gibi belirir, scale(0)'dan değil; çıkış girişten kısa, ease-in yok (emil, apple)
        'evo-layer-in': { from: { transform: 'scale(.96)', opacity: '0', filter: 'blur(4px)' }, to: { transform: 'none', opacity: '1', filter: 'blur(0)' } },
        'evo-layer-out': { from: { transform: 'none', opacity: '1' }, to: { transform: 'scale(.98)', opacity: '0' } },
        'evo-tip-in': { from: { transform: 'scale(.97)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        'evo-fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'evo-fade-out': { from: { opacity: '1' }, to: { opacity: '0' } },
        'evo-drawer-in': { from: { transform: 'translateX(24px)', opacity: '0' }, to: { transform: 'none', opacity: '1' } },
        'evo-drawer-out': { from: { transform: 'none', opacity: '1' }, to: { transform: 'translateX(24px)', opacity: '0' } },
      },
      animation: {
        'fade-in': 'fade-in .2s ease-out',
        'slide-in-right': 'slide-in-right .36s cubic-bezier(.2,1.05,.3,1)',
        'slide-in-left': 'slide-in-left .22s cubic-bezier(.2,.8,.2,1)',
        'sheet-up': 'sheet-up .38s cubic-bezier(.2,1.05,.3,1)',
        'pop-in': 'pop-in .26s cubic-bezier(.2,1.15,.3,1)',
        'evo-pop': 'evo-pop var(--dur-menu-in) var(--ease-out) both',
        'evo-menu-in': 'evo-layer-in var(--dur-menu-in) var(--ease-out) both',
        'evo-menu-out': 'evo-layer-out var(--dur-menu-out) var(--ease-out) both',
        'evo-tip-in': 'evo-tip-in var(--dur-tip) var(--ease-out) both',
        'evo-tip-out': 'evo-fade-out 100ms var(--ease-out) both',
        'evo-modal-in': 'evo-layer-in var(--dur-modal-in) var(--ease-out) both',
        'evo-modal-out': 'evo-layer-out var(--dur-menu-out) var(--ease-out) both',
        // İçerik karartmadan önce gider (140 < 180 ms): metin boş zeminde asılı kalmaz (impeccable hareket denetimi)
        'evo-scrim-in': 'evo-fade-in var(--dur-modal-in) var(--ease-out) both',
        'evo-scrim-out': 'evo-fade-out var(--dur-modal-out) var(--ease-out) both',
        'evo-drawer-in': 'evo-drawer-in var(--dur-modal-in) var(--ease-drawer) both',
        'evo-drawer-out': 'evo-drawer-out var(--dur-menu-out) var(--ease-drawer) both',
      },
    },
  },
  plugins: [
    // Dokunmatik ekranlarda (telefon, tablet) denetimler büyük kalır; fare ile masaüstünde sıkı yoğunluk
    ({ addVariant }) => {
      addVariant('coarse', '@media (pointer: coarse)');
      // Yeni tasarım sistemi yalnız <html data-evo> varken (docs/MOTION.md)
      addVariant('evo', ':root[data-evo] &');
      // Koyu tema + yeni tasarım (.dark da <html> üzerinde olduğu için evo:dark: birleşimi çalışmaz)
      addVariant('evodark', ':root[data-evo].dark &');
    },
  ],
};

import { describe, expect, it } from 'vitest';
import { inline, pdfMoney, pdfText, safeName } from './pdf';

describe('PDF metni', () => {
  it('Türkçe harfler kalır; yazı tipinde olmayan işaretler karşılığıyla değişir', () => {
    expect(pdfText('Işık, ğüşöç ĞÜŞİÖÇ â')).toBe('Işık, ğüşöç ĞÜŞİÖÇ â');
    expect(pdfText('₺20 → tamam ✓ 🎮')).toBe('TL20 -> tamam + ');
    expect(pdfText('“tırnak” – tire — uzun … € •')).toBe('“tırnak” – tire — uzun … € •');
    expect(pdfText(null)).toBe('');
  });
  it('para: TL ve döviz', () => {
    expect(pdfMoney(1234.5)).toBe('1.234,50 TL');
    expect(pdfMoney(20, 'USD')).toBe('20,00 USD');
    expect(pdfMoney(-0.001)).toBe('0,00 TL');
  });
  it('satır içi markdown', () => {
    expect(inline('Normal **kalın** ve `kod` [bağlantı](https://x) ![logo](a.png) _not_')).toEqual([
      { t: 'Normal ' },
      { t: 'kalın', b: true },
      { t: ' ve ' },
      { t: 'kod' },
      { t: ' ' },
      { t: 'bağlantı' },
      { t: ' ' },
      { t: '[görsel: logo]', m: true },
      { t: ' ' },
      { t: 'not', m: true },
    ]);
    expect(inline('dosya_adi_bu ve 2*3*4')).toEqual([{ t: 'dosya_adi_bu ve 2*3*4' }]);
  });
  it('dosya adı ASCII olur', () => {
    expect(safeName('Gece Adası — Oyun Tasarım Belgesi')).toBe('gece-adasi-oyun-tasarim-belgesi');
    expect(safeName('Görevler 2026-11-12')).toBe('gorevler-2026-11-12');
    expect(safeName('İŞÇİ ğüş')).toBe('isci-gus');
    expect(safeName('***')).toBe('moganbox');
  });
});

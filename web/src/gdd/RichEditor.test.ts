// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Markdown } from '@tiptap/markdown';
import { tidyMarkdown } from './RichEditor';

const roundtrip = (md: string) => {
  const ed = new Editor({
    extensions: [
      StarterKit.configure({ underline: false }),
      Image,
      Table,
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown.configure({ markedOptions: { gfm: true } } as any),
    ],
    content: md,
    contentType: 'markdown',
  });
  const out = tidyMarkdown((ed as any).getMarkdown());
  ed.destroy();
  return out;
};

describe('zengin editör Markdown gidiş-dönüş', () => {
  it('belgede kullanılan yazımlar bozulmadan geri gelir', () => {
    const md = [
      '## Oyun döngüsü',
      '',
      'Oyuncu [[Balıkçılık]] ile başlar, **kalın** ve *italik* yazı.',
      '',
      '- Madde bir',
      '- Madde iki',
      '',
      '- [ ] Açık soru',
      '- [x] Bitti',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[Topla] --> B[Sat]',
      '```',
      '',
      '![ekran](api.php?action=image&f=abc123def456abc123def456.webp)',
    ].join('\n');
    const out = roundtrip(md);
    expect(out).toContain('[[Balıkçılık]]');
    expect(out).not.toContain('\\[');
    expect(out).toContain('- [ ] Açık soru');
    expect(out).toContain('```mermaid\nflowchart LR\n  A[Topla] --> B[Sat]\n```');
    expect(out).toContain('![ekran](api.php?action=image&f=abc123def456abc123def456.webp)');
    expect(roundtrip(out)).toBe(out); // ikinci tur değiştirmez
  });
  it('tablolar korunur, fazla boş satır kalmaz', () => {
    const out = roundtrip('| Eşya | Fiyat |\n| --- | --- |\n| Olta | 50 |\n\nSon');
    expect(out).toMatch(/\| Eşya \| Fiyat \|/);
    expect(out).toMatch(/\| Olta \| 50 +\|/);
    expect(out).not.toMatch(/\n{3,}/);
  });
});

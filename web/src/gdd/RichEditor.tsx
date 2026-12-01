/*
 * Tasarım belgesi için zengin metin editörü (Tiptap). Belge her zaman Markdown olarak saklanır:
 * editör açılırken Markdown'u okur, her değişiklikte yeniden Markdown yazar. Böylece PDF, arama, [[bağlantılar]],
 * Unity ve eski "Yaz" görünümü aynen çalışır.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorContent, NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type Editor, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import CodeBlock from '@tiptap/extension-code-block';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Markdown } from '@tiptap/markdown';
import {
  ArrowArcLeft,
  ArrowArcRight,
  Code,
  FlowArrow,
  LinkSimple,
  ListBullets,
  ListChecks,
  ListNumbers,
  Quotes,
  Table as TableIcon,
  TextB,
  TextHTwo,
  TextHThree,
  TextItalic,
  TextStrikethrough,
} from '@phosphor-icons/react';
import { cn, safeHref } from '@/lib/utils';
import { Mermaid } from '@/components/Mermaid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tip } from '@/components/ui/menu';

export type RichHandle = { insertMarkdown: (md: string) => void; focus: () => void };

/** Tiptap'in Markdown çıktısını panelin yazım kurallarına çeker: [[bağlantılar]] kaçışsız, fazla boş satır yok. */
export function tidyMarkdown(md: string) {
  return md
    .replace(/\\\[\\\[([^\]\n]+?)\\\]\\\]/g, '[[$1]]')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Yeni tasarımda (evo) kod blokları: eşit aralıklı yazı, küçük boy, hafif yüzey. `.md` kapsayıcısına verilir. */
export const EVO_CODE =
  'evo:[&_pre]:rounded-[8px] evo:[&_pre]:bg-foreground/[.04] evo:[&_pre]:px-4 evo:[&_pre]:py-3 evo:[&_pre]:font-mono evo:[&_pre]:text-[12.5px] evo:[&_pre]:leading-relaxed evo:[&_pre_code]:text-[12.5px]';

export const MERMAID_SAMPLE = 'flowchart LR\n  A[Topla] --> B[Üret]\n  B --> C[Sat]\n  C --> A';

/** Kod bloğu; dili "mermaid" ise altında diyagramın kendisi de görünür. */
function CodeView({ node }: NodeViewProps) {
  const lang = node.attrs.language as string | null;
  return (
    <NodeViewWrapper className="my-3">
      <pre className="!my-0">
        {lang && (
          <span contentEditable={false} className="mb-1 block select-none text-[11.5px] font-medium text-muted-foreground evo:font-sans">
            {lang === 'mermaid' ? 'Diyagram (Mermaid)' : lang}
          </span>
        )}
        <NodeViewContent<'code'> as="code" />
      </pre>
      {lang === 'mermaid' && node.textContent.trim() && (
        <div contentEditable={false}>
          <Mermaid code={node.textContent} />
        </div>
      )}
    </NodeViewWrapper>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [, force] = useState(0);
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    const on = () => force(n => n + 1);
    editor.on('transaction', on);
    return () => {
      editor.off('transaction', on);
    };
  }, [editor]);
  const c = () => editor.chain().focus();
  const B = (label: string, Icon: React.ElementType, run: () => void, active?: boolean, disabled?: boolean) => (
    <Tip key={label} label={label}>
      <Button variant={active ? 'soft' : 'ghost'} size="icon-sm" onClick={run} aria-label={label} aria-pressed={active} disabled={disabled}>
        <Icon />
      </Button>
    </Tip>
  );
  const applyLink = () => {
    const href = safeHref(link || '');
    if (link === '') c().extendMarkRange('link').unsetLink().run();
    else if (href) c().extendMarkRange('link').setLink({ href }).run();
    setLink(null);
  };
  return (
    <div
      className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-xl border-b border-foreground/[.07] bg-card/95 px-2 py-1.5 backdrop-blur"
      role="toolbar"
      aria-label="Biçim araçları"
      onPointerDown={e => (e.target as HTMLElement).closest('button') && e.preventDefault()}
    >
      {B('Ara başlık', TextHTwo, () => c().toggleHeading({ level: 2 }).run(), editor.isActive('heading', { level: 2 }))}
      {B('Alt başlık', TextHThree, () => c().toggleHeading({ level: 3 }).run(), editor.isActive('heading', { level: 3 }))}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      {B('Kalın (Ctrl+B)', TextB, () => c().toggleBold().run(), editor.isActive('bold'))}
      {B('İtalik (Ctrl+I)', TextItalic, () => c().toggleItalic().run(), editor.isActive('italic'))}
      {B('Üstü çizili', TextStrikethrough, () => c().toggleStrike().run(), editor.isActive('strike'))}
      {B('Bağlantı', LinkSimple, () => setLink(link === null ? editor.getAttributes('link').href || 'https://' : null), editor.isActive('link'))}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      {B('Madde listesi', ListBullets, () => c().toggleBulletList().run(), editor.isActive('bulletList'))}
      {B('Numaralı liste', ListNumbers, () => c().toggleOrderedList().run(), editor.isActive('orderedList'))}
      {B('Görev ya da açık soru', ListChecks, () => c().toggleTaskList().run(), editor.isActive('taskList'))}
      {B('Alıntı', Quotes, () => c().toggleBlockquote().run(), editor.isActive('blockquote'))}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      {B('Tablo', TableIcon, () => c().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(), false, editor.isActive('table'))}
      {B('Kod', Code, () => c().toggleCodeBlock().run(), editor.isActive('codeBlock') && editor.getAttributes('codeBlock').language !== 'mermaid')}
      {B('Diyagram (akış şeması)', FlowArrow, () =>
        c()
          .insertContent({ type: 'codeBlock', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: MERMAID_SAMPLE }] })
          .run(),
      )}
      <span className="mx-1 h-5 w-px bg-foreground/10" />
      {B('Geri al (Ctrl+Z)', ArrowArcLeft, () => c().undo().run(), false, !editor.can().undo())}
      {B('Yinele (Ctrl+Y)', ArrowArcRight, () => c().redo().run(), false, !editor.can().redo())}
      {editor.isActive('table') && (
        <span className="ml-1 flex flex-wrap items-center gap-1 text-[12.5px]">
          <Button size="sm" variant="ghost" onClick={() => c().addRowAfter().run()}>
            + Satır
          </Button>
          <Button size="sm" variant="ghost" onClick={() => c().addColumnAfter().run()}>
            + Sütun
          </Button>
          <Button size="sm" variant="ghost" onClick={() => c().deleteRow().run()}>
            − Satır
          </Button>
          <Button size="sm" variant="ghost" onClick={() => c().deleteColumn().run()}>
            − Sütun
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive-fg" onClick={() => c().deleteTable().run()}>
            Tabloyu sil
          </Button>
        </span>
      )}
      {link !== null && (
        <form
          className="flex w-full items-center gap-2 pt-1.5"
          onSubmit={e => {
            e.preventDefault();
            applyLink();
          }}
        >
          <Input
            autoFocus
            value={link}
            onChange={e => setLink(e.target.value)}
            aria-label="Bağlantı adresi"
            placeholder="https://… (boş bırakırsan kaldırılır)"
            className="h-8"
          />
          <Button size="sm" type="submit">
            Uygula
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setLink(null)}>
            Vazgeç
          </Button>
        </form>
      )}
    </div>
  );
}

type Props = {
  value: string;
  onChange: (md: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  /** Yapıştırılan ya da bırakılan görseller (yükleyip Markdown olarak geri ekler) */
  onImages?: (files: File[]) => void;
  className?: string;
};

export const RichEditor = forwardRef<RichHandle, Props>(function RichEditor({ value, onChange, readOnly, placeholder, onImages, className }, ref) {
  const last = useRef(value);
  const cb = useRef({ onChange, onImages });
  cb.current = { onChange, onImages };
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, underline: false, link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
      CodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(CodeView) }),
      Image.configure({ allowBase64: false }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: placeholder || 'Yazmaya başla…' }),
      Markdown.configure({ markedOptions: { gfm: true } } as any),
    ],
    content: value,
    contentType: 'markdown',
    editable: !readOnly,
    immediatelyRender: true,
    editorProps: {
      attributes: { class: cn('md min-h-[320px] px-6 py-5 outline-none', EVO_CODE), 'aria-label': 'Bölüm metni', spellcheck: 'true' },
      handlePaste: (_v, e) => {
        const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
        if (!files.length || !cb.current.onImages) return false;
        cb.current.onImages(files);
        return true;
      },
      handleDrop: (_v, e) => {
        const files = [...((e as DragEvent).dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
        if (!files.length || !cb.current.onImages) return false;
        e.preventDefault();
        cb.current.onImages(files);
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const md = tidyMarkdown((editor as any).getMarkdown());
      last.current = md;
      cb.current.onChange(md);
    },
  });

  // Belge dışarıdan değişirse (başka sekmeden kayıt, panodan ekleme) editör güncellenir
  useEffect(() => {
    if (!editor || value === last.current) return;
    last.current = value;
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false } as any);
  }, [value, editor]);
  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  useImperativeHandle(
    ref,
    () => ({
      insertMarkdown: md =>
        editor
          ?.chain()
          .focus()
          .insertContent(md, { contentType: 'markdown' } as any)
          .run(),
      focus: () => editor?.commands.focus(),
    }),
    [editor],
  );

  if (!editor) return null;
  return (
    <div className={cn('rounded-[8px] bg-card shadow-card', className)}>
      {!readOnly && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
});

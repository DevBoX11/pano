import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ListChecks } from '@phosphor-icons/react';
import { DISCS, newTask, SIZES, type Board, type Disc, type Size } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/misc';
import { mutateTasks } from '@/tasks/ops';
import { cardText, type Card } from './model';
import type { BoardStore } from './store';

/** Kartın görev başlığı: başlık, metin ya da adı. */
const cardTitle = (c: Card) => (c.title || c.text || c.name || cardText(c) || 'Pano kartı').replace(/\s+/g, ' ').trim().slice(0, 300);

/** Seçilen kartlardan görev: disiplin, boyut ve kilometre taşı bir kez seçilir, her kart ayrı görev olur. */
export function TaskFromCards({
  store,
  ids,
  tasks,
  onClose,
  onDone,
}: {
  store: BoardStore;
  ids: string[] | null;
  tasks: Board | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [disc, setDisc] = useState<Disc | ''>('');
  const [size, setSize] = useState<Size | ''>('');
  const [ms, setMs] = useState('');
  const [busy, setBusy] = useState(false);
  const cards = (ids || []).map(id => store.card(id)).filter((c): c is Card => !!c && !c.task);
  useEffect(() => {
    if (!ids) return;
    // Kategori kartından disiplin tahmini: sanat/ışık → sanat, teknik → kod, oynanış/dünya/NPC → tasarım
    const cat = cards[0]?.cat;
    setDisc(cat === 'art' || cat === 'light' ? 'art' : cat === 'tech' ? 'code' : cat ? 'design' : '');
    setSize('');
    setMs(tasks?.milestones.find(m => tasks.tasks.some(t => t.ms === m.id && t.col !== 'done'))?.id || '');
  }, [ids]); // eslint-disable-line

  const create = async () => {
    setBusy(true);
    try {
      const made = cards.map(c => ({
        card: c,
        task: newTask(cardTitle(c), 'todo', {
          ms,
          ...(disc ? { disc } : {}),
          ...(size ? { size } : {}),
          card: { board: store.boardId, id: c.id },
          notes: [c.desc, c.notes].filter(Boolean).join('\n\n').slice(0, 5000),
          prio: c.priority === 'high' ? 2 : c.priority === 'low' ? 0 : 1,
        }),
      }));
      await mutateTasks(b => {
        b.tasks.push(...made.map(m => m.task));
      });
      store.change(d => ({
        ...d,
        cards: d.cards.map(k => {
          const m = made.find(x => x.card.id === k.id);
          return m ? { ...k, task: m.task.id } : k;
        }),
      }));
      toast.success(made.length === 1 ? 'Görev oluşturuldu. Kartın altındaki rozetten açabilirsin.' : `${made.length} görev oluşturuldu.`);
      onDone();
      onClose();
    } catch (e: any) {
      toast.error(e?.message || 'Görev oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={!!ids}
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      {ids && (
        <DialogContent
          title={cards.length === 1 ? 'Karttan görev' : `${cards.length} karttan görev`}
          description={cards.length === 1 ? `“${cardTitle(cards[0])}”` : 'Her kart ayrı bir görev olur; kartlarda görev rozeti çıkar.'}
        >
          <div className="grid gap-5">
            {!cards.length && <p className="text-[13.5px] text-muted-foreground">Seçilen kartların hepsinin zaten görevi var.</p>}
            <Field label="Disiplin">
              <div className="flex flex-wrap gap-1.5">
                {DISCS.map(([d, name, h]) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={disc === d}
                    onClick={() => setDisc(disc === d ? '' : d)}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium',
                      disc === d ? 'text-white' : 'bg-foreground/[.05] hover:bg-foreground/[.09]',
                    )}
                    style={disc === d ? { background: `hsl(${h} 60% 48%)` } : undefined}
                  >
                    <span className="size-2 rounded-full" style={{ background: `hsl(${h} 65% 52%)` }} />
                    {name}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Boyut">
              <div className="flex items-center gap-3">
                <Segmented value={size as any} options={SIZES.map(([s]) => [s, s] as [any, string])} onChange={v => setSize(v)} />
                <span className="text-[13px] text-muted-foreground">{size ? SIZES.find(s => s[0] === size)?.[2] : 'Sonra da verebilirsin'}</span>
              </div>
            </Field>
            <Field label="Kilometre taşı">
              <NativeSelect value={ms} onChange={e => setMs(e.target.value)}>
                <option value="">Yok</option>
                {tasks?.milestones.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.title || 'Adsız'}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Button busy={busy} disabled={!cards.length} onClick={create}>
              <ListChecks />
              {cards.length > 1 ? `${cards.length} görev oluştur` : 'Görev oluştur'}
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

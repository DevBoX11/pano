/*
 * Seçili kaydın inceleme paneli: geniş ekranda tablonun sağında durur, dar ekranda çekmece olur.
 * Okuma ve hızlı işlemler (durum, onay, fiş PDF) buradadır; alanları değiştirmek için düzenleyici açılır.
 */
import { CheckCircle, FilePdf, Hourglass, Image as ImageIcon, LockSimpleOpen, Paperclip, PencilSimple, SealCheck, XCircle } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Facts, Inspector, InspectorSection } from '@/components/workspace';
import { ApprovalStamp, fileSize, KIND_TONE, stampTime, StatusStamp } from './parts';
import { entryJournal, KIND_NAMES, money, statusName, type Account, type Entry, type FinData, type Status } from './model';

const fmtLong = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });

type Props = {
  entry: Entry | null;
  data: FinData;
  byCode: Map<string, Account>;
  fresh: boolean;
  onClose: () => void;
  onEdit: (e: Entry) => void;
  onStatus: (e: Entry, s: Status) => void;
  onStamp: (e: Entry, on: boolean) => void;
  onPdf: (e: Entry) => void;
  /** Sil ve diğer işlemler (kayıt satırındaki menünün aynısı) */
  more: (e: Entry) => React.ReactNode;
};

export function EntryInspector({ entry: e, data, byCode, fresh, onClose, onEdit, onStatus, onStamp, onPdf, more }: Props) {
  if (!e) return null;
  const a = byCode.get(e.account_code),
    p = byCode.get(e.pay_code);
  const lines = entryJournal(e);
  const sign = e.kind === 'expense' ? '−' : e.kind === 'income' ? '+' : '';
  const locked = !!e.stamped_at;
  return (
    <Inspector
      open
      onClose={onClose}
      title={e.description}
      label={
        <>
          <span className="tabular-nums">#{e.id}</span>
          <span aria-hidden>·</span>
          <span>{KIND_NAMES[e.kind]}</span>
          <span className="ml-auto">{locked ? <ApprovalStamp e={e} users={data.users} compact isNew={fresh} /> : 'Onaysız'}</span>
        </>
      }
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onEdit(e)}>
            <PencilSimple />
            {locked ? 'Görüntüle' : 'Düzenle'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onPdf(e)}>
            <FilePdf />
            Fiş PDF
          </Button>
          {more(e)}
          {data.can_stamp &&
            (locked ? (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onStamp(e, false)}>
                <LockSimpleOpen />
                Kilidi aç
              </Button>
            ) : (
              <Button size="sm" className="ml-auto" onClick={() => onStamp(e, true)}>
                <SealCheck />
                Onayla
              </Button>
            ))}
        </>
      }
    >
      <InspectorSection>
        <div className="flex items-baseline gap-2 tabular-nums">
          <b className={cn('text-[20px] font-semibold tracking-[-0.02em]', KIND_TONE[e.kind])}>
            {sign}
            {money(e.amount, e.currency)}
          </b>
          {e.currency !== 'TRY' && <span className="text-[13px] text-muted-foreground">{money(e.amount_try)}</span>}
        </div>
        {!locked ? (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Durum">
            {(['paid', 'pending', 'cancelled'] as Status[]).map(s => {
              const I = s === 'paid' ? CheckCircle : s === 'pending' ? Hourglass : XCircle;
              const on = e.status === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  disabled={on}
                  onClick={() => onStatus(e, s)}
                  className={cn(
                    'inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[12.5px] transition-colors',
                    on
                      ? s === 'paid'
                        ? 'bg-success/[.14] font-medium text-success-fg'
                        : s === 'pending'
                          ? 'bg-warning/15 font-medium text-warning-fg'
                          : 'bg-foreground/[.08] font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-foreground/[.06] hover:text-foreground',
                  )}
                >
                  <I weight={on ? 'fill' : 'regular'} className="size-3.5" />
                  {statusName(s, e.kind)}
                </button>
              );
            })}
          </div>
        ) : (
          <StatusStamp status={e.status} kind={e.kind} className="w-fit" />
        )}
      </InspectorSection>

      <InspectorSection>
        <Facts
          rows={[
            ['Tarih', fmtLong.format(new Date(e.date + 'T12:00:00'))],
            ...(e.party ? [[e.kind === 'income' ? 'Kimden' : 'Kime', e.party] as [string, React.ReactNode]] : []),
            [
              e.kind === 'transfer' ? 'Giden hesap' : e.kind === 'income' ? 'Gelir hesabı' : 'Gider hesabı',
              <>
                <b className="font-semibold tabular-nums">{e.account_code}</b> {a?.name}
              </>,
            ],
            [
              e.kind === 'income' ? 'Nereye' : 'Nereden',
              <>
                <b className="font-semibold tabular-nums">{e.pay_code}</b> {p?.name}
              </>,
            ],
            ...(e.currency !== 'TRY'
              ? [
                  [
                    'Kur',
                    <span className="tabular-nums">
                      {e.rate.toLocaleString('tr-TR')}
                      {e.paid_try != null && <span className="text-muted-foreground"> · bankadan {money(e.paid_try)}</span>}
                    </span>,
                  ] as [string, React.ReactNode],
                ]
              : []),
            ...(e.vat_rate ? [['KDV', `${e.vat_mode === 'reverse' ? 'Sorumlu sıfatıyla ' : ''}%${e.vat_rate}`] as [string, React.ReactNode]] : []),
            ...(e.project ? [['Proje', e.project] as [string, React.ReactNode]] : []),
            ...(e.tags.length ? [['Etiketler', e.tags.join(', ')] as [string, React.ReactNode]] : []),
          ]}
        />
      </InspectorSection>

      {lines.length > 0 && (
        <InspectorSection title="Yevmiye">
          <table className="w-full text-[12.5px] tabular-nums">
            <thead className="sr-only">
              <tr>
                <th>Hesap</th>
                <th>Borç</th>
                <th>Alacak</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="h-[22px]">
                  <td className={cn('truncate', l.credit && 'pl-3')} title={byCode.get(l.code)?.name}>
                    <span className="font-medium">{l.code}</span> <span className="text-muted-foreground">{byCode.get(l.code)?.name}</span>
                  </td>
                  <td className="whitespace-nowrap pl-2 text-right">{l.debit ? money(l.debit) : ''}</td>
                  <td className="whitespace-nowrap pl-2 text-right">{l.credit ? money(l.credit) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </InspectorSection>
      )}

      <InspectorSection title={`Belgeler${e.files.length ? ` (${e.files.length})` : ''}`}>
        {e.files.length ? (
          <ul className="grid gap-1">
            {e.files.map(f => {
              const img = f.mime.startsWith('image/');
              const I = f.mime === 'application/pdf' ? FilePdf : img ? ImageIcon : Paperclip;
              const href = `api.php?action=fin_file&id=${f.id}`;
              return (
                <li key={f.id} className="grid gap-1">
                  {img && (
                    <a href={href} target="_blank" rel="noopener" className="block overflow-hidden rounded-[7px] bg-foreground/[.04]">
                      <img src={href} alt={f.name} loading="lazy" className="max-h-40 w-full object-contain" />
                    </a>
                  )}
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener"
                    className="flex h-7 items-center gap-2 rounded-[7px] px-2 text-[12.5px] hover:bg-foreground/[.05] dark:hover:bg-white/[.06]"
                  >
                    <I weight="fill" className={cn('size-4 shrink-0', f.mime === 'application/pdf' ? 'text-destructive-fg' : 'text-info')} />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="shrink-0 text-[11.5px] text-muted-foreground">{fileSize(f.size)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">
            Belge yok.{' '}
            {!locked && (
              <button type="button" className="text-accent-foreground underline-offset-2 hover:underline" onClick={() => onEdit(e)}>
                Fiş ya da fatura ekle
              </button>
            )}
          </p>
        )}
      </InspectorSection>

      <InspectorSection>
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
          Ekleyen {data.users[String(e.created_by)] || '—'} · {stampTime(e.created_at)}
          {e.updated_at && e.updated_at !== e.created_at && (
            <>
              <br />
              Son değişiklik {data.users[String(e.updated_by)] || '—'} · {stampTime(e.updated_at)}
            </>
          )}
        </p>
      </InspectorSection>
    </Inspector>
  );
}

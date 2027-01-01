import { Archive, ArchiveRestore, Copy, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { duplicateClient, setArchived } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { relativeDay } from '../lib/dates.ts';
import { instagramProfileUrl } from '../lib/instagram.ts';
import { formatPhone } from '../lib/phone.ts';
import { navigate } from '../lib/router.ts';
import { leadingSend, STATUS_LABEL } from '../lib/status.ts';
import { deleteWithUndo, guard, showToast } from '../lib/ui.ts';
import { DealCard, DealSheet } from '../components/Deals.tsx';
import { ChannelIcon } from '../components/icons.tsx';
import { Avatar, Cover, StatusMark, StatusPill } from '../components/parts.tsx';
import { Timeline } from '../components/Timeline.tsx';
import { Empty, MenuSheet, ScreenHeader, Section } from '../components/ui.tsx';
import { ClientForm } from './ClientForm.tsx';

export function ClientDetail({ id }: { id: string }) {
  const data = useData();
  const client = data.clientById.get(id);
  const [sheet, setSheet] = useState<'menu' | 'edit' | 'deal' | null>(null);

  if (!client) {
    return (
      <main className="page">
        <ScreenHeader title="عميل" fallback="clients" />
        <Empty title="ما لقينا هالعميل" body="يمكن انحذف." />
      </main>
    );
  }

  const ads = data.ads.filter((a) => a.clientId === id).sort((a, b) => b.createdAt - a.createdAt);
  const sends = data.sends.filter((s) => s.clientId === id);
  const deals = data.deals.filter((d) => d.clientId === id).sort((a, b) => b.createdAt - a.createdAt);
  const lead = leadingSend(sends);
  const close = () => setSheet(null);

  const timeline = sends.flatMap((send) => {
    const ad = data.adById.get(send.adId);
    return send.history.map((item) => ({ ...item, tag: ads.length > 1 ? ad?.title || ad?.product || undefined : undefined }));
  });

  return (
    <main className="page">
      <ScreenHeader
        title="" fallback="clients"
        actions={
          <>
            <button type="button" className="icon-btn" aria-label="تعديل" onClick={() => setSheet('edit')}><Pencil size={21} /></button>
            <button type="button" className="icon-btn" aria-label="خيارات" onClick={() => setSheet('menu')}><Ellipsis size={24} /></button>
          </>
        }
      />

      <div className="flex items-center gap-4">
        <Avatar client={client} size={76} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[28px] leading-tight font-bold">{client.brand}</h1>
          <p className="mt-1 flex items-center gap-2 text-muted">
            {lead ? <><StatusMark status={lead.status} />{STATUS_LABEL[lead.status]}</> : 'لسا ما في إعلانات'}
          </p>
        </div>
      </div>
      {client.archived && <p className="mt-3 text-honey-ink">هالعميل بالأرشيف.</p>}

      <div className="mt-5 grid grid-cols-2 gap-3">
        {client.whatsapp ? (
          <a className="btn btn-soft flex-col gap-0.5! py-3" href={`https://wa.me/${client.whatsapp}`} target="_blank" rel="noopener">
            <span className="flex items-center gap-2"><ChannelIcon channel="whatsapp" />واتساب</span>
            <span className="ltr text-[13px] font-normal text-muted">{formatPhone(client.whatsapp)}</span>
          </a>
        ) : (
          <button type="button" className="btn btn-soft" onClick={() => setSheet('edit')}><ChannelIcon channel="whatsapp" />ضيف رقم</button>
        )}
        <a className="btn btn-soft flex-col gap-0.5! py-3" href={instagramProfileUrl(client.instagram)} target="_blank" rel="noopener">
          <span className="flex items-center gap-2"><ChannelIcon channel="instagram" />انستغرام</span>
          <span className="ltr max-w-full truncate text-[13px] font-normal text-muted">@{client.instagram}</span>
        </a>
      </div>

      <Section title="إعلاناته">
        <div className="scroll-x">
          <button
            type="button" onClick={() => navigate(`new?client=${client.id}`)}
            className="flex h-[196px] w-[120px] flex-col items-center justify-center gap-2 rounded-2xl bg-accent-soft font-medium text-accent-ink"
          >
            <Plus size={26} />إعلان جديد
          </button>
          {ads.map((ad) => {
            const status = data.latest.get(ad.id)?.status ?? 'ready';
            return (
              <button key={ad.id} type="button" className="w-[120px] text-start" onClick={() => navigate(`ad/${ad.id}`)}>
                <span className={`block h-[150px] overflow-hidden rounded-2xl ${ad.archived ? 'opacity-50' : ''}`}><Cover ad={ad} name={client.brand} /></span>
                <span className="mt-2 block truncate text-[15px]">{ad.title || ad.product || relativeDay(ad.madeAt)}</span>
                <span className="block truncate text-sm text-muted">{ad.archived ? 'مؤرشف' : STATUS_LABEL[status]}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="المصاري" aside={
        <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => setSheet('deal')}><Plus size={18} />سعر</button>
      }>
        {deals.length ? (
          <div className="grid gap-3">{deals.map((deal) => <DealCard key={deal.id} deal={deal} />)}</div>
        ) : (
          <p className="text-muted">لما يسأل عن السعر، سجّل هون شو حكيتله وعلى شو اتفقتوا.</p>
        )}
      </Section>

      <Section title="ملاحظات" aside={
        <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => setSheet('edit')}>{client.notes ? 'عدّل' : 'ضيف'}</button>
      }>
        {client.notes
          ? <p dir="auto" className="card p-4 break-words whitespace-pre-wrap">{client.notes}</p>
          : <p className="text-muted">ما في ملاحظات.</p>}
      </Section>

      {timeline.length > 0 && (
        <Section title="شو صار لهلا" aside={lead && <StatusPill status={lead.status} />}><Timeline items={timeline} /></Section>
      )}

      {sheet === 'edit' && <ClientForm client={client} onClose={close} />}
      {sheet === 'deal' && <DealSheet clientId={client.id} onClose={close} />}
      {sheet === 'menu' && (
        <MenuSheet
          title={client.brand} onClose={close}
          items={[
            {
              label: 'انسخ العميل', icon: <Copy size={20} />,
              onSelect: () => void guard(async () => {
                const copy = await duplicateClient(client.id);
                if (copy) {
                  showToast('انعملت نسخة');
                  navigate(`client/${copy}`, { replace: true });
                }
              }),
            },
            {
              label: client.archived ? 'رجّعه من الأرشيف' : 'أرشفة', icon: client.archived ? <ArchiveRestore size={20} /> : <Archive size={20} />,
              onSelect: () => void guard(async () => {
                await setArchived('clients', client.id, !client.archived);
                showToast(client.archived ? 'رجع من الأرشيف' : 'راح عالأرشيف مع إعلاناته', {
                  action: { label: 'تراجع', run: () => void guard(() => setArchived('clients', client.id, client.archived)) },
                });
              }),
            },
            {
              label: 'حذف', icon: <Trash2 size={20} />, danger: true,
              onSelect: () => deleteWithUndo({
                kind: 'clients', id: client.id, title: `تحذف ${client.brand}؟`, body: 'بينحذف معه كل إعلاناته ومسجاته ومصاريه.',
                done: 'انحذف العميل', onDeleted: () => navigate('clients', { replace: true }),
              }),
            },
          ]}
        />
      )}
    </main>
  );
}

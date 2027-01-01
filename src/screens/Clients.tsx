import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../lib/data.tsx';
import { relativeDay } from '../lib/dates.ts';
import { formatMoney, leftOf, totals } from '../lib/money.ts';
import { navigate } from '../lib/router.ts';
import { GROUP_LABEL, groupOf, leadingSend, STATUS_LABEL, type StatusGroup } from '../lib/status.ts';
import { searchKey } from '../lib/text.ts';
import type { Client, SendRecord } from '../lib/types.ts';
import { Growth } from '../components/icons.tsx';
import { Avatar, StatusMark } from '../components/parts.tsx';
import { Empty, TabTitle } from '../components/ui.tsx';
import { Filters, SearchBar } from './Ads.tsx';
import { ClientForm } from './ClientForm.tsx';

type Filter = 'all' | StatusGroup | 'owes' | 'archived';

interface Row {
  client: Client;
  lead: SendRecord | null;
  lastContact: number | null;
  owes: number;
}

export function Clients({ filter }: { filter: Filter }) {
  const data = useData();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const rows: Row[] = data.clients.map((client) => {
    const sends = data.sends.filter((s) => s.clientId === client.id && !s.archived);
    const contacts = sends.flatMap((s) => [s.lastTouchAt ?? 0, s.repliedAt ?? 0]);
    return {
      client,
      lead: leadingSend(sends),
      lastContact: Math.max(0, ...contacts) || null,
      owes: data.deals.filter((d) => d.clientId === client.id).reduce((sum, d) => sum + leftOf(d), 0),
    };
  });

  const inFilter = (row: Row, f: Filter) => {
    if (f === 'archived') return row.client.archived;
    if (row.client.archived) return false;
    if (f === 'all') return true;
    if (f === 'owes') return row.owes > 0;
    return row.lead !== null && groupOf(row.lead.status) === f;
  };
  const labels: Record<Filter, string> = { all: 'الكل', ...GROUP_LABEL, owes: 'باقي عليهم', archived: 'الأرشيف' };
  const filters: Filter[] = ['all', 'sent', 'replied', 'agreed', 'owes', 'ready', 'rejected', 'archived'];
  const options = filters
    .map((value) => ({ value, label: labels[value], count: rows.filter((r) => inFilter(r, value)).length }))
    .filter((o) => o.count > 0 || o.value === filter || o.value === 'all');

  const key = searchKey(query);
  const shown = rows
    .filter((row) => inFilter(row, filter))
    .filter(({ client }) => !key || searchKey([client.brand, client.instagram, client.whatsapp, client.notes].join(' ')).includes(key))
    .sort((a, b) => (b.lastContact ?? b.client.createdAt) - (a.lastContact ?? a.client.createdAt));

  const activeClients = new Set(rows.filter((r) => !r.client.archived).map((r) => r.client.id));
  const money = totals(data.deals.filter((d) => activeClients.has(d.clientId)));
  const show = (value: number) => formatMoney(value, data.settings.currency);

  return (
    <main className="page">
      <TabTitle title="العملاء" actions={
        <button type="button" className="icon-btn -me-2" aria-label="عميل جديد" onClick={() => setAdding(true)}><UserPlus size={23} /></button>
      } />
      {rows.length === 0 ? (
        <Empty
          art={<Growth stage={2} size={110} />} title="لسا ما في عملاء" body="العميل بينضاف لحاله لما تسجّل إعلان إله."
          action={<button type="button" className="btn btn-main btn-big w-full" onClick={() => navigate('new')}>ضيف إعلان وعميل</button>}
        />
      ) : (
        <>
          <SearchBar value={query} onChange={setQuery} label="دوّر على عميل" />
          <Filters value={filter} options={options} onChange={(value) => navigate(value === 'all' ? 'clients' : `clients?f=${value}`, { replace: true })} />
          {money.agreed > 0 && !key && (filter === 'all' || filter === 'agreed' || filter === 'owes') && (
            <dl className="card mt-4 grid grid-cols-3 px-2 py-3 text-center">
              {([['اتفقنا على', money.agreed], ['وصلك', money.paid], ['باقي إلك', money.left]] as const).map(([label, value]) => (
                <div key={label}>
                  <dd className="text-lg font-bold tabular-nums">{show(value)}</dd>
                  <dt className="text-sm text-muted">{label}</dt>
                </div>
              ))}
            </dl>
          )}
          {shown.length ? (
            <ul className="card mt-4 divide-y divide-line overflow-hidden">
              {shown.map(({ client, lead, lastContact, owes }) => (
                <li key={client.id}>
                  <button type="button" className="flex w-full items-center gap-3.5 p-3.5 text-start active:bg-sunken" onClick={() => navigate(`client/${client.id}`)}>
                    <Avatar client={client} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-semibold">{client.brand}</span>
                      <span className="block truncate text-[15px] text-muted">
                        {lastContact ? `آخر تواصل ${relativeDay(lastContact)}` : 'لسا ما تواصلت معه'}
                      </span>
                    </span>
                    <span className="flex flex-none flex-col items-end gap-0.5">
                      <span className="flex items-center gap-1.5 text-[15px]">
                        {lead ? <>{STATUS_LABEL[lead.status]}<StatusMark status={lead.status} size={24} /></> : <span className="text-muted">بدون إعلان</span>}
                      </span>
                      {owes > 0 && <span className="text-sm font-medium text-honey-ink">باقي {show(owes)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={key ? 'ما لقينا إشي' : 'ما في عملاء هون'} body={key ? `ما في عميل فيه "${query.trim()}".` : undefined}
              action={<button type="button" className="btn btn-soft w-full" onClick={() => { setQuery(''); navigate('clients', { replace: true }); }}>اعرض الكل</button>}
            />
          )}
        </>
      )}
      {adding && <ClientForm onClose={() => setAdding(false)} onSaved={(id) => navigate(`client/${id}`)} />}
    </main>
  );
}

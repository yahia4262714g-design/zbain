import { Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { addPayment, createDeal, duplicateDeal, removePayment, setStatus, updateDeal } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { formatDate } from '../lib/dates.ts';
import { parseAmount } from '../lib/digits.ts';
import { formatMoney, leftOf, paidOf } from '../lib/money.ts';
import { leadingSend } from '../lib/status.ts';
import type { Deal } from '../lib/types.ts';
import { deleteWithUndo, guard, showToast } from '../lib/ui.ts';
import { Field, MenuSheet, Sheet } from './ui.tsx';

export function DealSheet({ clientId, deal, onClose }: { clientId: string; deal?: Deal; onClose: () => void }) {
  const { settings, sends } = useData();
  const [title, setTitle] = useState(deal?.title ?? '');
  const [price, setPrice] = useState(deal?.price?.toString() ?? '');
  const [agreed, setAgreed] = useState(deal?.agreed?.toString() ?? '');
  const empty = parseAmount(price) === null && parseAmount(agreed) === null;

  const save = () => void guard(async () => {
    const input = { title: title.trim(), price: parseAmount(price), agreed: parseAmount(agreed) };
    if (deal) await updateDeal(deal.id, input);
    else await createDeal(clientId, input);
    onClose();
    const lead = leadingSend(sends.filter((s) => s.clientId === clientId && !s.archived));
    if (input.agreed && lead && lead.status !== 'agreed') {
      showToast('انحفظ السعر', { action: { label: 'خليها "اتفقنا"', run: () => void guard(() => setStatus(lead.id, 'agreed')) } });
    } else showToast('انحفظ السعر');
  });

  const money = (label: string, value: string, set: (v: string) => void) => (
    <Field label={`${label} (${settings.currency})`}>
      {(id) => (
        <input id={id} className="field" dir="ltr" inputMode="decimal" value={value} placeholder="0" onChange={(e) => set(e.target.value)} />
      )}
    </Field>
  );

  return (
    <Sheet title={deal ? 'عدّل الاتفاق' : 'سعر جديد'} onClose={onClose}>
      <div className="grid gap-4">
        <Field label="شو الشغل؟" optional>
          {(id) => <input id={id} className="field" value={title} placeholder="مثلا: 4 فيديوهات بالشهر" onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {money('السعر اللي حكيته', price, setPrice)}
          {money('اتفقنا على', agreed, setAgreed)}
        </div>
        <button type="button" className="btn btn-main btn-big mt-1" disabled={empty} onClick={save}>احفظ</button>
      </div>
    </Sheet>
  );
}

export function DealCard({ deal }: { deal: Deal }) {
  const { settings } = useData();
  const [sheet, setSheet] = useState<'menu' | 'edit' | 'pay' | null>(null);
  const [amount, setAmount] = useState('');
  const paid = paidOf(deal);
  const left = leftOf(deal);
  const money = (value: number) => formatMoney(value, settings.currency);
  const share = deal.agreed ? Math.min(1, paid / deal.agreed) : 0;
  const close = () => setSheet(null);

  return (
    <div className="card p-4">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold">{deal.title || 'اتفاق'}</h3>
        <button type="button" className="icon-btn -me-2 -mt-1 text-muted" aria-label="خيارات الاتفاق" onClick={() => setSheet('menu')}>
          <Pencil size={18} />
        </button>
      </div>
      <dl className="mt-1 grid grid-cols-3 gap-2">
        {([['السعر', deal.price], ['اتفقنا', deal.agreed], ['اندفع', deal.payments.length || deal.agreed ? paid : null]] as const).map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-[17px] font-semibold tabular-nums">{value === null ? 'لسا' : money(value)}</dd>
          </div>
        ))}
      </dl>
      {deal.agreed !== null && deal.agreed > 0 && (
        <>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${share * 100}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <p className={left ? 'font-medium text-honey-ink' : 'font-medium text-accent-ink'}>{left ? `باقي ${money(left)}` : 'اندفع كامل'}</p>
            <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => { setAmount(''); setSheet('pay'); }}>
              <Plus size={18} />دفعة
            </button>
          </div>
        </>
      )}
      {sheet === 'menu' && (
        <MenuSheet
          title={deal.title || 'اتفاق'} onClose={close}
          items={[
            { label: 'تعديل', icon: <Pencil size={20} />, onSelect: () => setSheet('edit') },
            { label: 'نسخ', icon: <Copy size={20} />, onSelect: () => void guard(() => duplicateDeal(deal.id)) },
            {
              label: 'حذف', icon: <Trash2 size={20} />, danger: true,
              onSelect: () => deleteWithUndo({ kind: 'deals', id: deal.id, title: 'تحذف هالاتفاق؟', body: 'مع كل دفعاته.', done: 'انحذف الاتفاق' }),
            },
          ]}
        />
      )}
      {sheet === 'edit' && <DealSheet clientId={deal.clientId} deal={deal} onClose={close} />}
      {sheet === 'pay' && (
        <Sheet title="الدفعات" onClose={close}>
          {deal.payments.length > 0 && (
            <ul className="card mb-4 divide-y divide-line px-4">
              {deal.payments.map((payment) => (
                <li key={payment.id} className="flex min-h-13 items-center gap-3">
                  <span className="font-semibold">{money(payment.amount)}</span>
                  <span className="flex-1 text-sm text-muted">{formatDate(payment.at)}</span>
                  <button
                    type="button" className="icon-btn -me-3 text-muted" aria-label={`شيل دفعة ${payment.amount}`}
                    onClick={() => void guard(async () => {
                      const before = deal.payments;
                      await removePayment(deal.id, payment.id);
                      showToast('انشالت الدفعة', { action: { label: 'تراجع', run: () => void guard(() => updateDeal(deal.id, { payments: before })) } });
                    })}
                  >
                    <X size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Field label={`دفعة جديدة (${settings.currency})`}>
            {(id) => (
              <input id={id} className="field" dir="ltr" inputMode="decimal" value={amount} placeholder={String(left || 0)} onChange={(e) => setAmount(e.target.value)} />
            )}
          </Field>
          {left > 0 && (
            <button type="button" className="chip mt-2" onClick={() => setAmount(String(left))}>دفع الباقي كله</button>
          )}
          <button
            type="button" className="btn btn-main btn-big mt-5 w-full" disabled={!parseAmount(amount)}
            onClick={() => void guard(async () => {
              await addPayment(deal.id, parseAmount(amount) ?? 0);
              close();
              showToast('انسجّلت الدفعة');
            })}
          >
            سجّل الدفعة
          </button>
        </Sheet>
      )}
    </div>
  );
}

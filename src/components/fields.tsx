import { CalendarPlus, ClipboardPaste, Copy, Eraser, FileText, Sparkles } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { copyText, readClipboard } from '../lib/clipboard.ts';
import { useData } from '../lib/data.tsx';
import { addDays, dayDiff, defaultTimeOn, fromInputs, relativeDayTime, toDateInput, toTimeInput } from '../lib/dates.ts';
import { buildIcs, googleCalendarUrl, type CalendarEvent } from '../lib/ics.ts';
import { cleanInstagram, instagramProfileUrl } from '../lib/instagram.ts';
import { formatPhone, normalizePhone, swapPalestinianCode } from '../lib/phone.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { saveFile } from '../lib/share.ts';
import { countChars, fillTemplate } from '../lib/text.ts';
import { showToast } from '../lib/ui.ts';
import type { TemplateKind } from '../lib/types.ts';
import { cx, Field, Sheet } from './ui.tsx';

export function InstagramField({ value, onChange, error }: {
  value: string; onChange: (value: string) => void; error?: string | null;
}) {
  const clean = cleanInstagram(value);
  return (
    <Field
      label="انستغرام"
      error={error}
      hint={clean ? (
        <span>
          رح ينحفظ: <span className="ltr font-medium text-ink">@{clean}</span>
          {' · '}
          <a className="text-accent-ink underline underline-offset-4" href={instagramProfileUrl(clean)} target="_blank" rel="noopener">
            افتح الصفحة
          </a>
        </span>
      ) : value.trim() ? 'الصق اليوزر أو رابط الصفحة.' : undefined}
    >
      {(id) => (
        <input
          id={id} className="field" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)}
          placeholder="@brand" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off"
          aria-invalid={Boolean(error)}
        />
      )}
    </Field>
  );
}

/** Shows the cleaned number before saving, so a wrong country code is easy to catch. */
export function PhoneField({ value, onChange, error }: {
  value: string; onChange: (value: string) => void; error?: string | null;
}) {
  const { settings } = useData();
  const { number, ok } = normalizePhone(value, settings.countryCode);
  const other = swapPalestinianCode(number);
  return (
    <Field
      label="واتساب"
      optional
      error={error}
      hint={value.trim() ? (
        ok ? (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>رح ينحفظ: <span className="ltr font-medium text-ink">{formatPhone(number)}</span></span>
            {other && (
              <button type="button" className="min-h-9 text-accent-ink underline underline-offset-4" onClick={() => onChange(`+${other}`)}>
                بدّله لـ<span className="ltr">+{other.slice(0, 3)}</span>
              </button>
            )}
          </span>
        ) : 'كمّل الرقم.'
      ) : undefined}
    >
      {(id) => (
        <input
          id={id} className="field" dir="ltr" type="tel" inputMode="tel" value={value} autoComplete="off"
          onChange={(e) => onChange(e.target.value)} placeholder="059 000 0000" aria-invalid={Boolean(error)}
        />
      )}
    </Field>
  );
}

/** Quick day chips first; the exact date and time only appear once a day is chosen. */
export function PlanPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const now = Date.now();
  const diff = value === null ? null : dayDiff(now, value);
  const days = [['اليوم', 0], ['بكرا', 1], ['بعد بكرا', 2]] as const;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="chip" aria-pressed={value === null} onClick={() => onChange(null)}>بدون موعد</button>
        {days.map(([label, n]) => (
          <button key={n} type="button" className="chip" aria-pressed={diff === n} onClick={() => onChange(defaultTimeOn(addDays(now, n), now))}>
            {label}
          </button>
        ))}
      </div>
      {value !== null && (
        <div className="mt-3 grid grid-cols-[3fr_2fr] gap-2">
          <input
            type="date" aria-label="التاريخ" className="field" value={toDateInput(value)}
            onChange={(e) => onChange(fromInputs(e.target.value, toTimeInput(value)) ?? value)}
          />
          <input
            type="time" aria-label="الوقت" className="field" value={toTimeInput(value)}
            onChange={(e) => onChange(fromInputs(toDateInput(value), e.target.value) ?? value)}
          />
        </div>
      )}
    </div>
  );
}

export function MessageBox({ value, onChange, brand, product, kind, aiRequest, minRows = 5, label = 'المسج' }: {
  value: string;
  onChange: (value: string) => void;
  brand: string;
  product: string;
  kind: TemplateKind;
  /** Builds the text for the AI chat. Leave out to hide the button. */
  aiRequest?: () => string;
  minRows?: number;
  label?: string;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [picking, setPicking] = useState(false);
  const { templates } = useData();

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 3}px`;
  }, [value]);

  function replace(next: string, note: string) {
    const before = value;
    onChange(next);
    if (before.trim() && before !== next) showToast(note, { action: { label: 'تراجع', run: () => onChange(before) } });
  }

  async function paste() {
    const text = await readClipboard();
    if (text) replace(text, 'انلصق المسج الجديد');
    else {
      area.current?.focus();
      showToast('اضغط مطوّل جوّا المربع واختار لصق');
    }
  }

  const visible = templates.filter((t) => !t.archived);
  const sorted = [...visible.filter((t) => t.kind === kind), ...visible.filter((t) => t.kind !== kind)];

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[15px] font-medium">{label}</span>
        <span className="text-sm text-muted">{countChars(value)} حرف</span>
      </div>
      <div className="rounded-[20px] border-[1.5px] border-line bg-surface transition-colors focus-within:border-accent">
        <textarea
          ref={area} dir={value ? 'auto' : 'rtl'} rows={minRows} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
          placeholder="الصق المسج هون…"
          className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-2 leading-7 outline-none"
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5">
          {/* Claude does not let a page read the clipboard. Holding the box shows the phone's own paste. */}
          {!IN_CLAUDE && (
            <button type="button" className="btn btn-plain min-h-11 px-3" onClick={paste}><ClipboardPaste size={19} />لصق</button>
          )}
          <button
            type="button" className="btn btn-plain min-h-11 px-3" disabled={!value}
            onClick={() => showToast(copyText(value) ? 'انتسخ المسج' : 'ما انتسخ. اضغط مطوّل وانسخ.')}
          >
            <Copy size={19} />نسخ
          </button>
          <button type="button" className="btn btn-plain min-h-11 px-3" disabled={!value} onClick={() => replace('', 'انمسح المسج')}>
            <Eraser size={19} />مسح
          </button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {sorted.length > 0 && (
          <button type="button" className="chip" onClick={() => setPicking(true)}><FileText size={18} />قوالب</button>
        )}
        {aiRequest && (
          <button
            type="button" className="chip"
            onClick={() => showToast(copyText(aiRequest()) ? 'الطلب منسوخ، الصقه بالـAI' : 'ما انتسخ الطلب')}
          >
            <Sparkles size={18} />جهّز طلب للـAI
          </button>
        )}
      </div>
      {picking && (
        <Sheet title="اختار قالب" onClose={() => setPicking(false)}>
          <ul className="grid gap-3">
            {sorted.map((template) => {
              const text = fillTemplate(template.body, { brand, product }, true);
              return (
                <li key={template.id}>
                  <button
                    type="button" className="card block w-full p-4 text-start"
                    onClick={() => { setPicking(false); replace(text, 'انحط القالب'); }}
                  >
                    <span className="font-semibold">{template.name}</span>
                    <span className="mt-1 line-clamp-3 block text-[15px] whitespace-pre-line text-muted">{text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

export function CalendarButton({ event, className }: { event: CalendarEvent; className?: string }) {
  const [open, setOpen] = useState(false);

  function addFile() {
    const file = new File([buildIcs(event)], 'reminder.ics', { type: 'text/calendar' });
    void saveFile(file).then((result) => {
      if (result === 'shared') setOpen(false);
      if (result === 'blocked') showToast('ما فتح ملف التقويم. جرّب Google Calendar.');
    });
  }

  return (
    <>
      <button type="button" className={cx('btn btn-soft', className)} onClick={() => setOpen(true)}>
        <CalendarPlus size={20} />أضف للتقويم
      </button>
      {open && (
        <Sheet title="أضف للتقويم" onClose={() => setOpen(false)}>
          <div className="card mb-4 p-4">
            <p className="font-semibold">{event.title}</p>
            <p className="text-muted">{relativeDayTime(event.start)}</p>
          </div>
          <button type="button" className="btn btn-main btn-big w-full" onClick={addFile}>تقويم الآيفون</button>
          <a
            className="btn btn-soft mt-3 w-full" href={googleCalendarUrl(event)} target="_blank" rel="noopener"
            onClick={() => setOpen(false)}
          >
            Google Calendar
          </a>
          <p className="mt-4 text-sm text-muted">
            التقويم هو اللي بينبّهك وقت الموعد. التطبيق نفسه ما بيقدر يبعت تنبيه وهو مسكّر.
          </p>
        </Sheet>
      )}
    </>
  );
}

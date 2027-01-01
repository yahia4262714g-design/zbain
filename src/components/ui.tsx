import { ArrowRight, Check, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { goBack } from '../lib/router.ts';
import { closeConfirm, closeStorageFull, closeToast, runToastAction, useUi } from '../lib/ui.ts';
import { IN_CLAUDE } from '../lib/platform.ts';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function ScreenHeader({ title, fallback, actions }: { title: string; fallback?: string; actions?: ReactNode }) {
  return (
    <header className="-mx-2 mb-4 flex min-h-12 items-center gap-1">
      <button type="button" className="icon-btn" aria-label="رجوع" onClick={() => goBack(fallback)}>
        <ArrowRight size={24} />
      </button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      {actions}
    </header>
  );
}

export function TabTitle({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end gap-3 pt-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-[32px] leading-tight font-bold">{title}</h1>
        {sub && <p className="mt-1 text-[15px] text-muted">{sub}</p>}
      </div>
      {actions}
    </header>
  );
}

export function Section({ title, aside, children, className }: {
  title: string; aside?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={cx('mt-8', className)}>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, error, optional, children }: {
  label: string; hint?: ReactNode; error?: string | null; optional?: boolean; children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-medium">
        {label}
        {optional && <span className="font-normal text-muted"> (اختياري)</span>}
      </label>
      {children(id)}
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">{error}</p>
      ) : (
        hint && <div className="mt-1.5 text-sm text-muted">{hint}</div>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: ReactNode; disabled?: boolean }[]; onChange: (value: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-sunken p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={cx(
            'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-[15px] transition-colors disabled:opacity-45',
            option.value === value ? 'bg-surface font-semibold shadow-sm' : 'text-muted',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: {
  checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-4 text-start"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className={cx('relative h-8 w-13 flex-none rounded-full transition-colors', checked ? 'bg-accent' : 'bg-line')}>
        <span className={cx(
          'absolute top-1 size-6 rounded-full bg-white shadow transition-[inset-inline-start]',
          checked ? 'start-6' : 'start-1',
        )} />
      </span>
    </button>
  );
}

export function Empty({ art, title, body, action }: { art?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-14 text-center">
      {art}
      <h2 className="mt-5 text-xl font-semibold">{title}</h2>
      {body && <p className="mt-2 max-w-72 text-muted">{body}</p>}
      {action && <div className="mt-6 w-full max-w-72">{action}</div>}
    </div>
  );
}

// ---------- Bottom sheet ----------

let openSheets = 0;

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    openSheets += 1;
    document.body.style.overflow = 'hidden';
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      openSheets -= 1;
      if (!openSheets) document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label="إغلاق" tabIndex={-1} className="backdrop absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="sheet relative max-h-[88dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] bg-bg px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+20px)] outline-none"
      >
        <div className="mb-3 flex min-h-11 items-center gap-2">
          <h2 className="min-w-0 flex-1 text-xl font-semibold">{title}</h2>
          <button type="button" className="icon-btn -me-2" aria-label="إغلاق" onClick={onClose}><X size={22} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export interface MenuItem {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  danger?: boolean;
}

export function MenuSheet({ title, items, onClose }: { title: string; items: (MenuItem | null)[]; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ul className="card divide-y divide-line overflow-hidden">
        {items.map((item) => item && (
          <li key={item.label}>
            <button
              type="button"
              className={cx('flex min-h-14 w-full items-center gap-4 px-4 text-start active:bg-sunken', item.danger && 'text-danger')}
              onClick={() => { onClose(); item.onSelect(); }}
            >
              <span className={item.danger ? '' : 'text-muted'}>{item.icon}</span>
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ---------- Things that live above every screen ----------

export function Overlays({ onBackup }: { onBackup: () => void }) {
  const { toast, confirm, storageFull } = useUi();
  return (
    <>
      {confirm && (
        <Sheet title={confirm.title} onClose={closeConfirm}>
          {confirm.body && <p className="mb-5 text-muted">{confirm.body}</p>}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="btn btn-soft" onClick={closeConfirm}>إلغاء</button>
            <button
              type="button"
              className={cx('btn', confirm.danger ? 'btn-danger' : 'btn-main')}
              onClick={() => { closeConfirm(); confirm.onYes(); }}
            >
              {confirm.yes}
            </button>
          </div>
        </Sheet>
      )}
      {storageFull && (
        <Sheet title="المساحة مليانة" onClose={closeStorageFull}>
          <p className="text-muted">
            ما انحفظ الملف لأنه ما ضل مساحة كافية. بياناتك القديمة كلها موجودة وما راح منها إشي.
          </p>
          <ul className="mt-4 grid gap-2">
            {(IN_CLAUDE ? [
              'احذف إعلانات قديمة ما عاد بدك ياها.',
              'شيل صور المنتج الزايدة من الإعلانات.',
            ] : [
              'خزّن الغلاف بس، وخلي الفيديو بالصور.',
              'افتح إعلان قديم، ومن القائمة اختار "شيل الفيديو من التطبيق".',
              'فضّي مساحة من الآيفون نفسه.',
            ]).map((line) => (
              <li key={line} className="flex gap-3"><Check size={20} className="mt-1 flex-none text-accent-ink" />{line}</li>
            ))}
          </ul>
          <button type="button" className="btn btn-main btn-big mt-6 w-full" onClick={closeStorageFull}>فهمت</button>
          <button type="button" className="btn btn-plain mt-1 w-full" onClick={() => { closeStorageFull(); onBackup(); }}>
            اعمل نسخة احتياطية
          </button>
        </Sheet>
      )}
      <div aria-live="polite" className="toasts pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+104px)] z-[60] flex justify-center px-5">
        {toast && (
          <div key={toast.id} className="toast pointer-events-auto flex max-w-full items-center gap-1 rounded-2xl bg-ink py-1 ps-5 pe-2 text-bg shadow-xl">
            <span className="min-w-0 py-2.5 text-[15px]">{toast.text}</span>
            {toast.action ? (
              <button type="button" className="min-h-11 flex-none rounded-xl px-4 font-semibold text-honey" onClick={runToastAction}>
                {toast.action.label}
              </button>
            ) : (
              <button type="button" aria-label="إغلاق" className="grid size-10 flex-none place-items-center opacity-70" onClick={closeToast}>
                <X size={18} />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

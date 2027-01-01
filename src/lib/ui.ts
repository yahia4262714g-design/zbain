import { useSyncExternalStore } from 'react';
import { purgeDeleted, softDelete, type Kind } from './actions.ts';
import { isQuotaError } from './storage.ts';

/** Tiny store for the few things that live above every screen: toast, confirmation and the full-storage notice. */
export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  onClose?: () => void;
}

export interface Confirm {
  title: string;
  body?: string;
  yes: string;
  danger?: boolean;
  onYes: () => void;
}

interface UiState {
  toast: Toast | null;
  confirm: Confirm | null;
  storageFull: boolean;
}

let state: UiState = { toast: null, confirm: null, storageFull: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<UiState>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

export const useUi = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;

export function showToast(text: string, options: Pick<Toast, 'action' | 'onClose'> = {}) {
  closeToast();
  const toast: Toast = { id: nextId++, text, ...options };
  set({ toast });
  timer = setTimeout(closeToast, options.action ? 7000 : 2800);
}

export function closeToast() {
  clearTimeout(timer);
  const { toast } = state;
  if (!toast) return;
  set({ toast: null });
  toast.onClose?.();
}

export function runToastAction() {
  clearTimeout(timer);
  const { toast } = state;
  set({ toast: null });
  toast?.action?.run();
}

export const askConfirm = (confirm: Confirm) => set({ confirm });
export const closeConfirm = () => set({ confirm: null });
export const closeStorageFull = () => set({ storageFull: false });

/** Run a save. A full phone gets its own clear notice; anything else gets a short message. */
export async function guard<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work();
  } catch (error) {
    if (isQuotaError(error)) set({ storageFull: true });
    else {
      console.error(error);
      showToast('ما انحفظ. جرّب مرة تانية.');
    }
    return undefined;
  }
}

/** Every delete goes through here: ask first, hide it, offer undo, and only then really remove it. */
export function deleteWithUndo(options: {
  kind: Kind;
  id: string;
  title: string;
  body?: string;
  done: string;
  onDeleted?: () => void;
}) {
  askConfirm({
    title: options.title,
    body: options.body,
    yes: 'احذف',
    danger: true,
    onYes: () =>
      void guard(async () => {
        const undo = await softDelete(options.kind, options.id);
        const at = Date.now();
        options.onDeleted?.();
        showToast(options.done, {
          action: { label: 'تراجع', run: () => void guard(undo) },
          onClose: () => void guard(() => purgeDeleted(at)),
        });
      }),
  });
}

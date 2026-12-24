/**
 * Framework-free toast store: call `showToast(message)` from anywhere (event
 * handlers, mutations), `<Toaster />` renders whatever is current.
 */

export type ToastTone = 'info' | 'success' | 'error';

export type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
};

type Listener = (toast: Toast | null) => void;

const VISIBLE_MS = 2600;

let current: Toast | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener(current);
}

export function showToast(message: string, tone: ToastTone = 'info'): void {
  current = { id: nextId++, message, tone };
  emit();

  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    current = null;
    emit();
  }, VISIBLE_MS);
}

export function subscribeToToasts(listener: Listener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getCurrentToast(): Toast | null {
  return current;
}

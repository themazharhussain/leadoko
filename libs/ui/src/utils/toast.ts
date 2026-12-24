/**
 * Framework-free toast store: call `showToast(message)` from anywhere (event
 * handlers, mutations), `<Toaster />` renders the stack.
 */

export type ToastTone = 'info' | 'success' | 'error';

export type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
};

type Listener = () => void;

// Errors stay longer: people need time to read what went wrong.
const VISIBLE_MS: Record<ToastTone, number> = { info: 4000, success: 4000, error: 9000 };
const MAX_VISIBLE = 4;

let toasts: Toast[] = [];
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function dismissToast(id: number): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter((toast) => toast.id !== id);
  emit();
}

export function showToast(message: string, tone: ToastTone = 'info'): void {
  // The same message twice in a row is one toast, with its timer restarted.
  const repeat = toasts.find((toast) => toast.message === message && toast.tone === tone);
  if (repeat) dismissToast(repeat.id);

  const toast: Toast = { id: nextId++, message, tone };
  toasts = [...toasts, toast];
  for (const old of toasts.slice(0, -MAX_VISIBLE)) dismissToast(old.id);

  timers.set(
    toast.id,
    setTimeout(() => dismissToast(toast.id), VISIBLE_MS[tone])
  );
  emit();
}

export function subscribeToToasts(listener: Listener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getToasts(): Toast[] {
  return toasts;
}

const NONE: Toast[] = [];
export function getServerToasts(): Toast[] {
  return NONE;
}

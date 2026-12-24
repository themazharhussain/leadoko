import { showToast } from './toast';

/** Copies text and says so; when the browser refuses, asks the person to copy it themselves. */
export async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    showToast('Copied.');
  } catch {
    showToast('Couldn’t copy. Select the text and copy it yourself.', 'error');
  }
}

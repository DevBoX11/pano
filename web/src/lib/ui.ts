/** Görünümler arası komutlar (komut paleti → aktif görünüm). */
export type Cmd = 'new-task' | 'import-doc' | 'copy-summary' | 'new-section' | 'export-doc' | 'export-tasks' | 'export-doc-pdf' | 'export-tasks-pdf';
export const sendCmd = (c: Cmd) => window.dispatchEvent(new CustomEvent<Cmd>('pano:cmd', { detail: c }));
export function onCmd(fn: (c: Cmd) => void) {
  const h = (e: Event) => fn((e as CustomEvent<Cmd>).detail);
  window.addEventListener('pano:cmd', h);
  return () => window.removeEventListener('pano:cmd', h);
}

// Notes of the session on screen, kept by the window.
export function notes(element: HTMLElement, session: { id: string; title: string } | null): void {
  const key = `notas:${session?.id ?? ''}`;
  const heading = document.createElement('p');
  heading.textContent = `Notas de "${session?.title ?? 'nenhuma sessão'}"`;
  const box = document.createElement('textarea');
  box.rows = 10;
  box.style.cssText =
    'width:100%;margin-top:8px;padding:8px;font:inherit;color:inherit;background:var(--raise);border:0;border-radius:8px';
  box.value = localStorage.getItem(key) ?? '';
  box.addEventListener('input', () => localStorage.setItem(key, box.value));
  element.append(heading, box);
}

export function visualAddress(input: string) {
  const value = input.trim();
  if (
    /^https?:\/\//i.test(value) ||
    /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1)(?::\d+)?(?:[/?#]|$)/i.test(value)
  ) {
    try {
      const url = new URL(/^https?:/i.test(value) ? value : 'http://' + value);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password)
        return { url: url.href };
    } catch {
      return null;
    }
  }
  if (
    /\.html?$/i.test(value) &&
    !value.startsWith('/') &&
    !/[:\\?#]/.test(value) &&
    !value.split('/').includes('..')
  )
    return { file: value };
  return null;
}
// The site or HTML file written around `offset` in a piece of text: what the
// Visuals can show. Sources and Markdown have no interface.
export function visualTarget(text: string, offset: number) {
  const stop = /[\s"'`<>(){}|]/;
  let from = offset;
  let to = offset;
  while (from > 0 && !stop.test(text[from - 1])) from--;
  while (to < text.length && !stop.test(text[to])) to++;
  const word = text.slice(from, to).replace(/^\[(?!::)|[.,;:!?\]]+$/g, '');
  const value = word.replace(/(\.html?):\d+(-\d+)?$/i, '$1');
  const found = visualAddress(value);
  if (!found) return null;
  return { value, file: !!found.file, from, to: from + word.length };
}

export function staticPage(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const el of template.content.querySelectorAll(
    'meta,base,script,iframe,object,embed,link,svg,math',
  ))
    el.remove();
  for (const el of template.content.querySelectorAll('[href]')) el.removeAttribute('href');
  return (
    `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">` +
    template.innerHTML
  );
}

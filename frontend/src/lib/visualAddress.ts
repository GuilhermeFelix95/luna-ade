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

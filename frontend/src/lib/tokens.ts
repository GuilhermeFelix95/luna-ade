// A context size short enough for the composer bar.
export const shortTokens = (tokens: number) =>
  tokens < 999_500
    ? `${Math.round(tokens / 1000)}K`
    : `${(tokens / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;

// A token count for the line under the box: 819, 2,8k, 1,3M.
export function compactTokens(tokens: number) {
  if (tokens < 1000) return String(tokens);
  const [value, unit] = tokens < 999_950 ? [tokens / 1000, 'k'] : [tokens / 1_000_000, 'M'];
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unit}`;
}

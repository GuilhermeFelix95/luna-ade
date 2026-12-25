// A context size short enough for the composer bar.
export const shortTokens = (tokens: number) =>
  tokens < 999_500
    ? `${Math.round(tokens / 1000)}K`
    : `${(tokens / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;

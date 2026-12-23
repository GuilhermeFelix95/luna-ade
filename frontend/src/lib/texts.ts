// Every user-facing text lives here (specs/ui.md).
export const texts = {
  empty: 'Escolha a pasta em que o Claude Code vai rodar.',
  pick: 'Escolher pasta',
  change: 'Trocar pasta',
  opening: 'Abrindo terminal…',
  exited: (code: number) => `O processo terminou (código ${code}).`,
  restart: 'Reiniciar',
  trustTitle: (name: string) => `Confiar em ${name}?`,
  trustBody: 'Hooks e configurações deste repositório podem executar comandos na sua máquina.',
  trust: 'Confiar',
  cancel: 'Cancelar',
  agentNotFound: 'Claude Code não encontrado. Instale o comando claude e tente de novo.',
  startFailed: (reason: string) => `Não foi possível abrir o terminal: ${reason}`,
  retry: 'Tentar de novo',
};

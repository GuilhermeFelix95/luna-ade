type Server = { name: string; transport: string; url: string; command: string; args: string[] };

/** Keeps only the fields of the chosen transport before saving. */
export function cleanServers<T extends Server>(servers: T[]): T[] {
  return servers.map((server) => {
    const http = server.transport === 'http';
    return {
      ...server,
      name: server.name.trim(),
      url: http ? server.url.trim() : '',
      command: http ? '' : server.command.trim(),
      args: http ? [] : (server.args ?? []).filter((arg) => arg !== ''),
    };
  });
}

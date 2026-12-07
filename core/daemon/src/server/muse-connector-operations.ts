import type { DaemonClientCore } from "@getluna/client/internal/daemon-client-core";
import {
  ScheduleCreateRequestSchema,
  ScheduleUpdateRequestSchema,
} from "@getluna/protocol/schedule/rpc-schemas";
import { z } from "zod";
import { ScheduleTargetSchema } from "@getluna/protocol/schedule/types";

const text = z.string().min(1);
const filePath = z.object({ cwd: text, path: z.string() }).strict();
const terminalId = z.object({ terminalId: text }).strict();
const scheduleId = z.object({ id: text }).strict();
const empty = z.object({}).strict();
const cron = z.object({ type: z.literal("cron"), expression: text, timezone: text.optional() });
const scheduleAgentConfig = ScheduleTargetSchema.options[1].shape.config
  .omit({
    mcpServers: true,
    providerOptions: true,
    featureValues: true,
  })
  .strict();
const scheduleTarget = z.discriminatedUnion("type", [
  ScheduleTargetSchema.options[0],
  z.object({ type: z.literal("new-agent"), config: scheduleAgentConfig }),
]);

// Explicit projection: never return raw daemon config, which includes envOverrides and secrets.
const settings = z
  .object({
    autoArchiveAfterMerge: z.boolean().optional(),
    enableTerminalAgentHooks: z.boolean().optional(),
    idleRuntimeCleanup: z.boolean().optional(),
    resumeOnStartup: z.boolean().optional(),
    resumePrompt: z.string().optional(),
    appendSystemPrompt: z.string().optional(),
  })
  .strict();

export interface MuseOperation {
  description: string;
  inputSchema: z.ZodType;
  execute: (client: DaemonClientCore, input: unknown) => Promise<unknown>;
}

function operation<S extends z.ZodType>(
  description: string,
  inputSchema: S,
  run: (client: DaemonClientCore, input: z.output<S>) => Promise<unknown>,
): MuseOperation {
  return {
    description,
    inputSchema,
    execute: (client, input) => run(client, inputSchema.parse(input)),
  };
}

async function readSettings(client: DaemonClientCore) {
  const { config } = await client.getDaemonConfig();
  return settings.strip().parse(config);
}

export const museOperations: Readonly<Record<string, MuseOperation>> = {
  "files.list": operation(
    "Lista um diretório local; cwd é absoluto e path é relativo.",
    filePath,
    (client, input) => client.listDirectory(input.cwd, input.path),
  ),
  "files.read": operation(
    "Lê até 1 MiB em base64 e retorna modifiedAt/revision para escrita segura.",
    filePath,
    async (client, input) => {
      const { bytes, ...metadata } = await client.readFile(
        input.cwd,
        input.path,
        undefined,
        1024 * 1024,
      );
      return {
        ...metadata,
        content: Buffer.from(bytes).toString("base64"),
        contentEncoding: "base64",
      };
    },
  ),
  "files.write": operation(
    "Grava conteúdo; use modifiedAt/revision da leitura anterior. Conflitos são retornados em status.",
    filePath.extend({
      content: z.string().max(1_400_000),
      contentEncoding: z.enum(["utf-8", "base64"]).optional(),
      expectedModifiedAt: text,
      expectedRevision: text.optional(),
    }),
    (client, input) => client.writeFile(input),
  ),
  "files.create": operation(
    "Cria arquivo vazio ou diretório.",
    z
      .object({
        cwd: text,
        parentPath: z.string(),
        name: text,
        kind: z.enum(["file", "directory"]),
      })
      .strict(),
    (client, input) => client.createFileEntry(input),
  ),
  "files.rename": operation(
    "Renomeia uma entrada.",
    filePath.extend({ name: text }),
    (client, input) => client.renameFileEntry(input),
  ),
  "files.duplicate": operation("Duplica uma entrada.", filePath, (client, input) =>
    client.duplicateFileEntry(input),
  ),
  "files.delete": operation(
    "Exclui uma entrada do disco. Operação destrutiva.",
    filePath,
    (client, input) => client.deleteFileEntry(input),
  ),
  "terminals.list": operation(
    "Lista terminais; filtros opcionais por cwd e workspaceId.",
    z.object({ cwd: text.optional(), workspaceId: text.optional() }).strict(),
    (client, input) =>
      client.listTerminals(input.cwd, undefined, { workspaceId: input.workspaceId }),
  ),
  "terminals.create": operation(
    "Cria terminal persistente ou executa command com args.",
    z
      .object({
        cwd: text,
        workspaceId: text,
        name: text.optional(),
        command: text.optional(),
        args: z.array(z.string()).optional(),
      })
      .strict(),
    (client, { cwd, name, ...options }) => client.createTerminal(cwd, name, undefined, options),
  ),
  "terminals.capture": operation(
    "Captura saída do terminal. Use após write para acompanhar execução.",
    terminalId.extend({
      start: z.number().int().optional(),
      end: z.number().int().optional(),
      stripAnsi: z.boolean().optional(),
    }),
    (client, { terminalId: id, ...options }) => client.captureTerminal(id, options),
  ),
  "terminals.write": operation(
    "Envia texto literal ao terminal; inclua \\r para Enter. Confirma envio, não conclusão.",
    terminalId.extend({ text: z.string().max(64_000) }),
    async (client, input) => {
      const listed = await client.listTerminals();
      if (!listed.terminals.some((terminal) => terminal.id === input.terminalId))
        throw new Error("Terminal not found");
      client.sendTerminalInput(input.terminalId, { type: "input", data: input.text });
      // A correlated request after the input keeps the socket open until the daemon processes it.
      await client.captureTerminal(input.terminalId, { start: 0, end: 0 });
      return { sent: true, terminalId: input.terminalId };
    },
  ),
  "terminals.rename": operation(
    "Altera o título do terminal.",
    terminalId.extend({ title: text }),
    (client, input) => client.renameTerminal(input),
  ),
  "terminals.kill": operation("Encerra o terminal e seu processo.", terminalId, (client, input) =>
    client.killTerminal(input.terminalId),
  ),
  "schedules.list": operation("Lista agendamentos.", empty, (client) => client.scheduleList()),
  "schedules.create": operation(
    "Cria agendamento cron para agente existente ou novo agente.",
    ScheduleCreateRequestSchema.omit({ type: true, requestId: true })
      .extend({ cadence: cron, target: scheduleTarget })
      .strict(),
    (client, input) => client.scheduleCreate(input),
  ),
  "schedules.inspect": operation("Consulta agendamento e execuções.", scheduleId, (client, input) =>
    client.scheduleInspect(input),
  ),
  "schedules.logs": operation("Consulta resultados das execuções.", scheduleId, (client, input) =>
    client.scheduleLogs(input),
  ),
  "schedules.update": operation(
    "Atualiza agendamento existente.",
    ScheduleUpdateRequestSchema.omit({ type: true, requestId: true, scheduleId: true })
      .extend({ id: text, cadence: cron.optional() })
      .strict(),
    (client, input) => client.scheduleUpdate(input),
  ),
  "schedules.pause": operation("Pausa agendamento.", scheduleId, (client, input) =>
    client.schedulePause(input),
  ),
  "schedules.resume": operation("Retoma agendamento pausado.", scheduleId, (client, input) =>
    client.scheduleResume(input),
  ),
  "schedules.run-once": operation(
    "Executa agendamento uma vez agora.",
    scheduleId,
    (client, input) => client.scheduleRunOnce(input),
  ),
  "schedules.delete": operation("Remove agendamento.", scheduleId, (client, input) =>
    client.scheduleDelete(input),
  ),
  "settings.get": operation(
    "Lê somente configurações operacionais permitidas; não retorna segredos.",
    empty,
    (client) => readSettings(client),
  ),
  "settings.patch": operation(
    "Altera somente os campos operacionais listados no schema.",
    settings,
    async (client, input) => {
      await client.patchDaemonConfig(input);
      return readSettings(client);
    },
  ),
};

/** Existing schedules can contain MCP credentials; project only public launch fields. */
export function projectMuseScheduleResult(result: unknown): unknown {
  const payload = result as { schedule?: unknown; schedules?: unknown[] };
  const project = (value: unknown) => {
    if (!value || typeof value !== "object") return value;
    const schedule = value as { target?: { type?: string; config?: Record<string, unknown> } };
    if (schedule.target?.type !== "new-agent") return value;
    return {
      ...schedule,
      target: {
        type: "new-agent",
        config: scheduleAgentConfig.strip().parse(schedule.target.config),
      },
    };
  };
  return {
    ...payload,
    ...(payload.schedule ? { schedule: project(payload.schedule) } : {}),
    ...(payload.schedules ? { schedules: payload.schedules.map(project) } : {}),
  };
}

export function museOperationPaths() {
  return Object.fromEntries(
    Object.entries(museOperations).map(([name, entry]) => [
      `/api/muse-connector/operations/${name}`,
      {
        post: {
          operationId: name.replaceAll(".", "_"),
          summary: entry.description,
          requestBody: {
            required: true,
            content: { "application/json": { schema: z.toJSONSchema(entry.inputSchema) } },
          },
          responses: {
            "200": {
              description: "Resultado. Verifique error/status antes de considerar concluído.",
            },
            "400": { description: "Payload inválido" },
            "403": { description: "Acesso direto a arquivo privado bloqueado" },
            "409": { description: "Conflito de versão do arquivo" },
            "502": { description: "Operação local falhou" },
          },
        },
      },
    ]),
  );
}

import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";

const { openAiConstructorOptionsMock, transcriptionsCreateMock } = vi.hoisted(() => ({
  openAiConstructorOptionsMock: vi.fn(),
  transcriptionsCreateMock: vi.fn(),
}));

vi.mock("openai", () => ({
  OpenAI: vi.fn(function OpenAI(options: unknown) {
    openAiConstructorOptionsMock(options);
    return {
      audio: {
        transcriptions: {
          create: transcriptionsCreateMock,
        },
      },
    };
  }),
}));

import { OpenAISTT } from "./stt.js";

describe("OpenAISTT", () => {
  afterEach(() => {
    openAiConstructorOptionsMock.mockReset();
    transcriptionsCreateMock.mockReset();
  });

  test("passes configured baseUrl to the OpenAI client", () => {
    const provider = new OpenAISTT(
      { apiKey: "sk-test", baseUrl: "https://speech.example.com/v1" },
      pino({ level: "silent" }),
    );

    expect(provider.id).toBe("openai");
    expect(openAiConstructorOptionsMock).toHaveBeenCalledWith({
      apiKey: "sk-test",
      baseURL: "https://speech.example.com/v1",
    });
  });

  test("passes transcription prompt to OpenAI REST STT", async () => {
    transcriptionsCreateMock.mockImplementation(
      async (request: { file: NodeJS.ReadableStream }) => {
        await new Promise<void>((resolve, reject) => {
          request.file.once("error", reject);
          request.file.once("end", resolve);
          request.file.resume();
        });
        return { text: "hello" };
      },
    );

    const provider = new OpenAISTT(
      { apiKey: "sk-test", model: "gpt-4o-transcribe" },
      pino({ level: "silent" }),
    );
    const session = provider.createSession({
      logger: pino({ level: "silent" }),
      language: "en",
      prompt: "Only transcribe the speaker.",
    });

    const transcript = new Promise<string>((resolve, reject) => {
      session.on("transcript", (event) => {
        if (event.isFinal) {
          resolve(event.transcript);
        }
      });
      session.on("error", (error) => {
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });

    await session.connect();
    session.appendPcm16(Buffer.from([0, 0, 0, 0]));
    session.commit();

    await expect(transcript).resolves.toBe("hello");
    expect(transcriptionsCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        language: "en",
        model: "gpt-4o-transcribe",
        prompt: "Only transcribe the speaker.",
        response_format: "json",
      }),
    );
  });

  test("keeps consecutive audio segments separate while transcription is pending", async () => {
    const recordings: Buffer[] = [];
    transcriptionsCreateMock.mockImplementation(
      async ({ file }: { file: AsyncIterable<Buffer> }) => {
        const chunks: Buffer[] = [];
        for await (const chunk of file) chunks.push(chunk);
        recordings.push(Buffer.concat(chunks));
        return { text: "ok" };
      },
    );
    const logger = pino({ level: "silent" });
    const session = new OpenAISTT({ apiKey: "sk-test" }, logger).createSession({ logger });
    const commits: Array<{ segmentId: string; previousSegmentId: string | null }> = [];
    session.on("committed", (event) => commits.push(event));
    let completed = 0;
    const done = new Promise<void>((resolve, reject) => {
      session.on("error", reject);
      session.on("transcript", () => {
        if (++completed === 2) resolve();
      });
    });
    await session.connect();
    session.appendPcm16(Buffer.from([1, 2]));
    session.appendPcm16(Buffer.from([3, 4]));
    session.commit();
    session.appendPcm16(Buffer.from([5, 6]));
    session.commit();
    await done;
    session.close();
    for (const wav of recordings) {
      expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
      expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
      expect(wav.readUInt32LE(24)).toBe(session.requiredSampleRate);
      expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    }
    expect(recordings.map((wav) => wav.subarray(44).toString("hex")).sort()).toEqual([
      "01020304",
      "0506",
    ]);
    expect(commits[1]?.segmentId).not.toBe(commits[0]?.segmentId);
    expect(commits[1]?.previousSegmentId).toBe(commits[0]?.segmentId);
  });
});

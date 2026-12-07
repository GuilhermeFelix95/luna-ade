import { inject } from "vitest";
import { describe, expect, test } from "vitest";
import { createAppWebSocketFactory } from "./websocket-factory";

declare module "vitest" {
  interface ProvidedContext {
    passwordlessSocketUrl: string;
  }
}

function openPasswordlessSocketConnection(url: string): Promise<WebSocket> {
  const socket = createAppWebSocketFactory()(url, {
    headers: {},
    protocols: undefined,
  });

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("Timed out waiting for the WebSocket connection"));
    }, 2_000);

    socket.addEventListener?.("open", () => {
      clearTimeout(timeout);
      resolve(socket as WebSocket);
    });
    socket.addEventListener?.("error", () => {
      clearTimeout(timeout);
      reject(new Error("WebSocket connection failed before open"));
    });
  });
}

describe("browser WebSocket transport", () => {
  test("opens when the server selects no subprotocol", async () => {
    const socket = await openPasswordlessSocketConnection(inject("passwordlessSocketUrl"));

    try {
      expect(socket.protocol).toBe("");
    } finally {
      socket.close();
    }
  });
});

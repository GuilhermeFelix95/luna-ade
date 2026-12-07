import { defaultWebSocketFactory } from "@getluna/client/internal/daemon-client-websocket-transport";
import type { WebSocketFactory } from "@getluna/client/internal/daemon-client-transport-types";

export function createAppWebSocketFactory(): WebSocketFactory {
  return defaultWebSocketFactory;
}

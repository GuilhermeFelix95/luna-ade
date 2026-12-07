import { describe, expect, test } from "vitest";
import {
  buildDaemonWebSocketUrl,
  extractHostPortFromWebSocketUrl,
  parseConnectionUri,
  serializeConnectionUri,
  serializeConnectionUriForStorage,
} from "./daemon-endpoints.js";

describe("connection URI parsing", () => {
  test("round-trips a tcp host and port", () => {
    const parsed = parseConnectionUri("tcp://localhost:6767");
    expect(parsed).toEqual({ host: "localhost", port: 6767, isIpv6: false, useTls: false });
    expect(serializeConnectionUri(parsed)).toBe("tcp://localhost:6767");
  });

  test("round-trips an SSL-enabled IPv6 host", () => {
    const parsed = parseConnectionUri("tcp://[::1]:6767?ssl=true");
    expect(parsed).toEqual({ host: "::1", port: 6767, isIpv6: true, useTls: true });
    expect(serializeConnectionUri(parsed)).toBe("tcp://[::1]:6767?ssl=true");
  });

  test("parses and stores a password without exposing it in the public serializer", () => {
    const parsed = parseConnectionUri("tcp://localhost:6767?ssl=true&password=secret");
    expect(serializeConnectionUri(parsed)).toBe("tcp://localhost:6767?ssl=true");
    expect(serializeConnectionUriForStorage(parsed)).toBe(
      "tcp://localhost:6767?ssl=true&password=secret",
    );
  });

  test("rejects missing ports and unsupported schemes", () => {
    expect(() => parseConnectionUri("tcp://localhost")).toThrow("port is required");
    expect(() => parseConnectionUri("http://localhost:6767")).toThrow("must be tcp:");
  });
});

describe("daemon WebSocket URLs", () => {
  test("uses TLS only when requested", () => {
    expect(buildDaemonWebSocketUrl("example.com:443", { useTls: false })).toBe(
      "ws://example.com:443/ws",
    );
    expect(buildDaemonWebSocketUrl("example.com:6767", { useTls: true })).toBe(
      "wss://example.com:6767/ws",
    );
  });

  test("extracts host and port from WebSocket URLs", () => {
    expect(extractHostPortFromWebSocketUrl("wss://[::1]:443/ws")).toBe("[::1]:443");
  });
});

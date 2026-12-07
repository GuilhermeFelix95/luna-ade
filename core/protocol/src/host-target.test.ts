import { expect, test } from "vitest";
import { localListenOfHostTarget, parseHostTarget } from "./host-target.js";

test.each([
  ["127.0.0.1:6767", "tcp://127.0.0.1:6767"],
  ["4321", "tcp://127.0.0.1:4321"],
  ["[::1]:4321", "tcp://[::1]:4321"],
  ["unix:///tmp/luna.sock", "unix:///tmp/luna.sock"],
  ["pipe://\\\\.\\pipe\\luna", "pipe://\\\\.\\pipe\\luna"],
  ["wss://example.com/custom?token=secret", "wss://example.com"],
  ["tcp://example.com:6767?password=secret", "tcp://example.com:6767"],
])(
  "the shared connector accepts %s and exposes only safe display text",
  (connection, description) => {
    expect(parseHostTarget(connection).description).toBe(description);
  },
);
test("SSH daemon credentials are separate from SSH authentication and excluded from display text", () => {
  expect(parseHostTarget("ssh://deploy@build-box:2222?daemonPort=7777&password=secret")).toEqual({
    kind: "ssh",
    ssh: { host: "deploy@build-box", sshPort: 2222, daemonPort: 7777 },
    password: "secret",
    description: "ssh://build-box:2222 (daemon port 7777)",
  });
});
test.each([
  "",
  "ssh://-bad",
  "ssh://user:secret@host",
  "ssh://host?unknown=secret",
  "unix://",
  "tcp://host:0",
  "C:\\Users\\socket",
  "alice:example-secret@localhost:6767",
  "not-a-scheme://localhost:6767",
  "localhost/path:6767",
  "localhost?password=example-secret:6767",
  "localhost#example-secret:6767",
  "tcp://localhost/path:6767",
])("invalid target syntax is rejected without echoing %s", (connection) => {
  expect(() => parseHostTarget(connection)).toThrow("Invalid host connection");
});

test("SSH aliases and DNS names retain their connection semantics", () => {
  expect(parseHostTarget("build-box.example.:6767").description).toBe(
    "tcp://build-box.example.:6767",
  );
  expect(parseHostTarget("ssh://deploy@my_ssh-alias")).toMatchObject({
    kind: "ssh",
    ssh: { host: "deploy@my_ssh-alias" },
  });
});

test("encoded SSH usernames cannot leak into the target description", () => {
  expect(parseHostTarget("ssh://alice%3Aexample-secret@my-alias").description).toBe(
    "ssh://my-alias (daemon port 6767)",
  );
});

test.each([
  ["127.0.0.1:6767", "127.0.0.1:6767"],
  ["4321", "127.0.0.1:4321"],
  ["tcp://[::1]:4321?password=secret", "[::1]:4321"],
  ["tcp://example.com:6767?ssl=true", "example.com:6767"],
  ["ws://localhost:6767/ws", "localhost:6767"],
  ["wss://example.com/ws", "example.com:443"],
  ["unix:///tmp/luna.sock", "unix:///tmp/luna.sock"],
  ["/tmp/luna.sock", "unix:///tmp/luna.sock"],
  ["~/luna.sock", "unix://~/luna.sock"],
  ["pipe://\\\\.\\pipe\\luna", "pipe://\\\\.\\pipe\\luna"],
  ["\\\\.\\pipe\\luna", "pipe://\\\\.\\pipe\\luna"],
])("a daemon on this machine serving %s records listen address %s", (connection, listen) => {
  expect(localListenOfHostTarget(parseHostTarget(connection))).toBe(listen);
});

test.each(["ssh://box?daemonPort=7000"])(
  "%s does not dial a listen address directly",
  (connection) => {
    expect(localListenOfHostTarget(parseHostTarget(connection))).toBeNull();
  },
);

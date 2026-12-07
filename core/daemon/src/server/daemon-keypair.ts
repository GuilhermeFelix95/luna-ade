import { existsSync, readFileSync } from "node:fs";
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from "node:crypto";
import path from "node:path";
import { z } from "zod";
import type pino from "pino";

import { ensurePrivateFile, writePrivateFileAtomicSync } from "./private-files.js";

const KeyPairSchema = z.object({
  v: z.literal(2),
  publicKeyB64: z.string().min(1),
  secretKeyB64: z.string().min(1),
});

type StoredKeyPair = z.infer<typeof KeyPairSchema>;

interface KeyPair {
  publicKey: KeyObject;
  secretKey: KeyObject;
}

const RAW_KEY_BYTES = 32;
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const X25519_SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");

const KEYPAIR_FILENAME = "daemon-keypair.json";

export interface DaemonKeyPairBundle {
  keyPair: KeyPair;
  publicKeyB64: string;
}

export async function loadOrCreateDaemonKeyPair(
  lunaHome: string,
  logger?: pino.Logger,
): Promise<DaemonKeyPairBundle> {
  const log = logger?.child({ module: "daemon-keypair" });
  const filePath = path.join(lunaHome, KEYPAIR_FILENAME);

  if (existsSync(filePath)) {
    try {
      ensurePrivateFile(filePath);
      const raw = readFileSync(filePath, "utf8");
      const parsed = KeyPairSchema.parse(JSON.parse(raw));

      const publicBytes = decodeRawKey(parsed.publicKeyB64);
      const secretBytes = decodeRawKey(parsed.secretKeyB64);
      const publicKey = createPublicKey({
        key: Buffer.concat([X25519_SPKI_PREFIX, publicBytes]),
        format: "der",
        type: "spki",
      });
      const secretKey = createPrivateKey({
        key: Buffer.concat([X25519_PKCS8_PREFIX, secretBytes]),
        format: "der",
        type: "pkcs8",
      });
      const publicKeyB64 = publicBytes.toString("base64");

      log?.info({ filePath }, "Loaded daemon keypair");
      return { keyPair: { publicKey, secretKey }, publicKeyB64 };
    } catch (error) {
      log?.warn({ err: error, filePath }, "Failed to load daemon keypair, regenerating");
    }
  }

  const generated = generateKeyPairSync("x25519");
  const publicBytes = rawBytes(generated.publicKey.export({ format: "der", type: "spki" }));
  const secretBytes = rawBytes(generated.privateKey.export({ format: "der", type: "pkcs8" }));
  const keyPair = { publicKey: generated.publicKey, secretKey: generated.privateKey };
  const publicKeyB64 = publicBytes.toString("base64");
  const secretKeyB64 = secretBytes.toString("base64");

  const payload: StoredKeyPair = {
    v: 2,
    publicKeyB64,
    secretKeyB64,
  };

  writePrivateFileAtomicSync(filePath, JSON.stringify(payload, null, 2) + "\n");
  log?.info({ filePath }, "Saved daemon keypair");

  return { keyPair, publicKeyB64 };
}

function decodeRawKey(value: string): Buffer {
  const decoded = Buffer.from(value, "base64");
  if (decoded.byteLength !== RAW_KEY_BYTES || decoded.toString("base64") !== value) {
    throw new Error("Invalid X25519 key encoding");
  }
  return decoded;
}

function rawBytes(der: Buffer | Uint8Array): Buffer {
  const bytes = Buffer.from(der).subarray(-RAW_KEY_BYTES);
  if (bytes.byteLength !== RAW_KEY_BYTES) throw new Error("Invalid X25519 key encoding");
  return bytes;
}

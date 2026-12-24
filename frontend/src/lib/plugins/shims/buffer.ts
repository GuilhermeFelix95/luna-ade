// What amaro, made for Node, takes from "node:buffer": decoding its own
// WebAssembly from base64.
export const Buffer = {
  from: (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
};

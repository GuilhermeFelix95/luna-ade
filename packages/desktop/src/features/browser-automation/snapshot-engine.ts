import { ARIA_SNAPSHOT_SCRIPT_MARKER, buildAriaSnapshotScript } from "./aria-snapshot-script.js";

export interface SnapshotPage {
  getURL(): string;
  executeJavaScript(code: string): Promise<unknown>;
}

export interface BrowserAriaSnapshot {
  format: "aria-yaml";
  snapshot: string;
  truncated: boolean;
  delta?: boolean;
  changed?: boolean;
  stats: BrowserAriaSnapshotStats;
}

export interface BrowserAriaSnapshotStats {
  nodeCount: number;
  refCount: number;
  textLength: number;
  iframeCount?: number;
  maxDepth?: number;
}

interface SnapshotNode {
  kind: "role" | "text" | "group";
  role?: string;
  name?: string;
  text?: string;
  tagName?: string;
  attributes?: string[];
  ref?: string;
  fingerprint?: BrowserRefFingerprint;
  children?: SnapshotNode[];
}

interface BrowserRefFingerprint {
  role: string;
  name: string;
  tagName: string;
  type: string;
  ariaLabel: string;
}

interface RawAriaSnapshot {
  marker: string;
  selectorMissing?: boolean;
  selector?: string;
  root: SnapshotNode;
  refs: BrowserRefMetadata[];
  truncated: boolean;
  stats: BrowserAriaSnapshotStats;
}

interface BrowserRefMetadata {
  ref: string;
  fingerprint: BrowserRefFingerprint;
}

interface BrowserRefState {
  refs: Map<string, BrowserRefMetadata>;
  lastSnapshot?: string;
}

export type BrowserRefActionResult =
  | { ok: true }
  | { ok: false; reason: "stale_ref" | "missing_ref" };
type BrowserRefFailure = Extract<BrowserRefActionResult, { ok: false }>;

type BrowserRefResolveResult = { ok: true; metadata: BrowserRefMetadata } | BrowserRefFailure;

const TRUNCATION_MARKER = '- text: "Snapshot truncated."';
const MAX_RENDERED_TEXT_LENGTH = 80_000;

export class BrowserSnapshotEngine {
  private readonly statesByBrowserId = new Map<string, BrowserRefState>();

  async snapshot(input: {
    browserId: string;
    page: SnapshotPage;
    interactive?: boolean;
    delta?: boolean;
    selector?: string;
    maxDepth?: number;
  }): Promise<BrowserAriaSnapshot> {
    const script = buildAriaSnapshotScript({
      ...(input.selector ? { selector: input.selector } : {}),
      ...(input.maxDepth !== undefined ? { maxDepth: input.maxDepth } : {}),
    });
    const rawSnapshot = parseAriaSnapshot(await input.page.executeJavaScript(script));
    if (rawSnapshot.selectorMissing) {
      throw new Error(`Selector not found: ${rawSnapshot.selector ?? input.selector ?? ""}`);
    }
    const effectiveRoot = input.interactive
      ? filterInteractiveNodes(rawSnapshot.root)
      : rawSnapshot.root;
    const rendered = renderSnapshot(effectiveRoot);
    const capped = capRenderedSnapshot(rendered, rawSnapshot.truncated);
    const previousSnapshot = this.statesByBrowserId.get(input.browserId)?.lastSnapshot;
    this.statesByBrowserId.set(input.browserId, {
      refs: new Map(rawSnapshot.refs.map((ref) => [ref.ref, ref])),
      lastSnapshot: capped.snapshot,
    });
    if (input.delta && previousSnapshot !== undefined) {
      const diff = computeSnapshotDelta(previousSnapshot, capped.snapshot);
      return {
        format: "aria-yaml",
        snapshot: diff.changed ? diff.text : "No changes since last snapshot.",
        truncated: capped.truncated,
        delta: true,
        changed: diff.changed,
        stats: {
          ...rawSnapshot.stats,
          refCount: rawSnapshot.refs.length,
          textLength: diff.changed ? diff.text.length : 0,
        },
      };
    }
    return {
      format: "aria-yaml",
      snapshot: capped.snapshot,
      truncated: capped.truncated,
      ...(input.delta ? { delta: false, changed: true } : {}),
      stats: {
        ...rawSnapshot.stats,
        refCount: rawSnapshot.refs.length,
        textLength: capped.snapshot.length,
      },
    };
  }

  async check(input: {
    browserId: string;
    page: SnapshotPage;
    ref: string;
    checked: boolean;
  }): Promise<BrowserRefActionResult> {
    return this.runRefScript(input, (ref) => buildCheckScript(ref, input.checked));
  }

  async focus(input: {
    browserId: string;
    page: SnapshotPage;
    ref: string;
  }): Promise<BrowserRefActionResult> {
    return this.runRefScript(input, (ref) => buildFocusScript(ref));
  }

  listRefMetadata(browserId: string): BrowserRefMetadata[] {
    const state = this.statesByBrowserId.get(browserId);
    return state ? Array.from(state.refs.values()) : [];
  }

  async fill(input: {
    browserId: string;
    page: SnapshotPage;
    ref: string;
    value: string;
  }): Promise<BrowserRefActionResult> {
    return this.runRefScript(input, (ref) => buildFillScript(ref, input.value));
  }

  async select(input: {
    browserId: string;
    page: SnapshotPage;
    ref: string;
    value: string;
  }): Promise<BrowserRefActionResult> {
    return this.runRefScript(input, (ref) => buildSelectScript(ref, input.value));
  }

  clearBrowser(browserId: string): void {
    this.statesByBrowserId.delete(browserId);
  }

  runtimeElementExpression(input: { browserId: string; ref: string }): string | BrowserRefFailure {
    const resolved = this.resolveRef(input);
    if (!resolved.ok) {
      return resolved;
    }
    return buildRuntimeElementExpression(resolved.metadata);
  }

  private async runRefScript(
    input: { browserId: string; page: SnapshotPage; ref: string },
    buildScript: (ref: BrowserRefMetadata) => string,
  ): Promise<BrowserRefActionResult> {
    const resolved = this.resolveRef(input);
    if (!resolved.ok) {
      return resolved;
    }
    const result = await input.page.executeJavaScript(buildScript(resolved.metadata));
    return readActionResult(result, true);
  }

  private resolveRef(input: { browserId: string; ref: string }): BrowserRefResolveResult {
    const state = this.statesByBrowserId.get(input.browserId);
    if (!state) {
      return { ok: false, reason: "stale_ref" };
    }
    const metadata = state.refs.get(input.ref);
    if (!metadata) {
      return { ok: false, reason: "missing_ref" };
    }
    return { ok: true, metadata };
  }
}

function readActionResult(value: unknown, staleWhenFalse: boolean): BrowserRefActionResult {
  if (value === false && staleWhenFalse) {
    return { ok: false, reason: "stale_ref" };
  }
  if (isActionFailure(value)) {
    return { ok: false, reason: value.reason };
  }
  return { ok: true };
}

function isActionFailure(value: unknown): value is BrowserRefFailure {
  if (!value || typeof value !== "object") {
    return false;
  }
  const reason = (value as Record<string, unknown>).reason;
  return reason === "stale_ref" || reason === "missing_ref";
}

function parseAriaSnapshot(value: unknown): RawAriaSnapshot {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!parsed || typeof parsed !== "object") {
    return emptySnapshot();
  }
  const record = parsed as Record<string, unknown>;
  if (record.marker !== ARIA_SNAPSHOT_SCRIPT_MARKER) {
    return emptySnapshot();
  }
  if (record.selectorMissing === true) {
    return {
      marker: ARIA_SNAPSHOT_SCRIPT_MARKER,
      selectorMissing: true,
      selector: readString(record.selector) ?? undefined,
      root: emptySnapshot().root,
      refs: [],
      truncated: false,
      stats: { nodeCount: 0, refCount: 0, textLength: 0 },
    };
  }
  const root = parseSnapshotNode(record.root);
  return {
    marker: ARIA_SNAPSHOT_SCRIPT_MARKER,
    root: root ?? emptySnapshot().root,
    refs: parseRefs(record.refs),
    truncated: record.truncated === true,
    stats: parseStats(record.stats),
  };
}

function emptySnapshot(): RawAriaSnapshot {
  return {
    marker: ARIA_SNAPSHOT_SCRIPT_MARKER,
    root: { kind: "role", role: "document", name: "", tagName: "document", children: [] },
    refs: [],
    truncated: false,
    stats: { nodeCount: 0, refCount: 0, textLength: 0, iframeCount: 0, maxDepth: 0 },
  };
}

function parseSnapshotNode(value: unknown): SnapshotNode | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  const kind = record.kind;
  if (kind !== "role" && kind !== "text" && kind !== "group") {
    return null;
  }
  return {
    kind,
    ...(readString(record.role) ? { role: readString(record.role) ?? undefined } : {}),
    ...(readString(record.name) ? { name: readString(record.name) ?? undefined } : {}),
    ...(readString(record.text) ? { text: readString(record.text) ?? undefined } : {}),
    ...(readString(record.tagName) ? { tagName: readString(record.tagName) ?? undefined } : {}),
    ...(readString(record.ref) ? { ref: readString(record.ref) ?? undefined } : {}),
    ...(parseFingerprint(record.fingerprint)
      ? { fingerprint: parseFingerprint(record.fingerprint) ?? undefined }
      : {}),
    attributes: readStringArray(record.attributes),
    children: Array.isArray(record.children)
      ? record.children.flatMap((child): SnapshotNode[] => {
          const parsed = parseSnapshotNode(child);
          return parsed ? [parsed] : [];
        })
      : [],
  };
}

function parseRefs(value: unknown): BrowserRefMetadata[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item): BrowserRefMetadata[] => {
    if (!item || typeof item !== "object") {
      return [];
    }
    const record = item as Record<string, unknown>;
    const ref = readString(record.ref);
    const fingerprint = parseFingerprint(record.fingerprint);
    return ref && fingerprint ? [{ ref, fingerprint }] : [];
  });
}

function parseFingerprint(value: unknown): BrowserRefFingerprint | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as Record<string, unknown>;
  const role = readString(record.role);
  const name = readString(record.name);
  const tagName = readString(record.tagName);
  const type = readString(record.type);
  const ariaLabel = readString(record.ariaLabel);
  if (role === null || name === null || tagName === null || type === null || ariaLabel === null) {
    return null;
  }
  return { role, name, tagName, type, ariaLabel };
}

function parseStats(value: unknown): BrowserAriaSnapshotStats {
  if (!value || typeof value !== "object") {
    return { nodeCount: 0, refCount: 0, textLength: 0 };
  }
  const record = value as Record<string, unknown>;
  return {
    nodeCount: readNumber(record.nodeCount) ?? 0,
    refCount: readNumber(record.refCount) ?? 0,
    textLength: readNumber(record.textLength) ?? 0,
    ...(readNumber(record.iframeCount) !== null
      ? { iframeCount: readNumber(record.iframeCount) ?? undefined }
      : {}),
    ...(readNumber(record.maxDepth) !== null
      ? { maxDepth: readNumber(record.maxDepth) ?? undefined }
      : {}),
  };
}

function renderSnapshot(root: SnapshotNode): string {
  const lines = renderNode(root, 0);
  return lines.length > 0 ? lines.join("\n") : "- document";
}

function renderNode(node: SnapshotNode, depth: number): string[] {
  if (node.kind === "group") {
    return (node.children ?? []).flatMap((child) => renderNode(child, depth));
  }
  const indent = "  ".repeat(depth);
  if (node.kind === "text") {
    return [`${indent}- text: ${JSON.stringify(node.text ?? "")}`];
  }
  const attrs = [...(node.attributes ?? [])];
  if (node.ref) {
    attrs.push(`ref=${node.ref}`);
  }
  const suffix = attrs.length > 0 ? ` [${attrs.join(" ")}]` : "";
  const ownLine = `${indent}- ${node.role ?? "generic"}${node.name ? ` ${JSON.stringify(node.name)}` : ""}${suffix}`;
  const childLines = (node.children ?? []).flatMap((child) => renderNode(child, depth + 1));
  return [ownLine, ...childLines];
}

function capRenderedSnapshot(
  snapshot: string,
  alreadyTruncated: boolean,
): { snapshot: string; truncated: boolean } {
  if (snapshot.length <= MAX_RENDERED_TEXT_LENGTH && !alreadyTruncated) {
    return { snapshot, truncated: false };
  }
  if (snapshot.length + 1 + TRUNCATION_MARKER.length <= MAX_RENDERED_TEXT_LENGTH) {
    return { snapshot: `${snapshot}\n${TRUNCATION_MARKER}`, truncated: true };
  }
  const availableLength = MAX_RENDERED_TEXT_LENGTH - TRUNCATION_MARKER.length - 1;
  const capped = snapshot.slice(0, Math.max(0, availableLength)).replace(/\n[^\n]*$/, "");
  return { snapshot: `${capped}\n${TRUNCATION_MARKER}`, truncated: true };
}

function filterInteractiveNodes(node: SnapshotNode): SnapshotNode {
  const keptChildren = (node.children ?? [])
    .map(filterInteractiveNodes)
    .filter((child) => Boolean(child.ref) || (child.children && child.children.length > 0));
  return {
    ...node,
    children: keptChildren,
  };
}

function computeSnapshotDelta(
  previous: string,
  current: string,
): { changed: boolean; text: string } {
  if (previous === current) {
    return { changed: false, text: "" };
  }
  const prevLines = previous.split("\n");
  const currLines = current.split("\n");
  const prevSet = new Set(prevLines);
  const currSet = new Set(currLines);
  const removed = prevLines.filter((line) => !currSet.has(line)).map((line) => `- ${line}`);
  const added = currLines.filter((line) => !prevSet.has(line)).map((line) => `+ ${line}`);
  const combined = [...removed.slice(0, 80), ...added.slice(0, 120)];
  if (combined.length === 0) {
    return { changed: false, text: "" };
  }
  return { changed: true, text: combined.join("\n") };
}

function buildCheckScript(metadata: BrowserRefMetadata, checked: boolean): string {
  return String.raw`(() => {
    const resolved = ${buildResolveExpression(metadata)};
    if (!resolved.ok) return resolved;
    const element = resolved.element;
    element.scrollIntoView?.({ block: 'center', inline: 'center' });
    element.focus?.();
    const desired = ${JSON.stringify(checked)};
    if ('checked' in element && Boolean(element.checked) !== desired) {
      element.click?.();
      if (Boolean(element.checked) !== desired) {
        element.checked = desired;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    return { ok: true };
  })()`;
}

function buildFocusScript(metadata: BrowserRefMetadata): string {
  return String.raw`(() => {
    const resolved = ${buildResolveExpression(metadata)};
    if (!resolved.ok) return resolved;
    const element = resolved.element;
    element.scrollIntoView?.({ block: 'center', inline: 'center' });
    element.focus?.();
    return { ok: true };
  })()`;
}

export function buildAnnotateOverlayScript(refs: BrowserRefMetadata[]): string {
  const entries = refs.map((item) => ({ ref: item.ref, fingerprint: item.fingerprint }));
  return String.raw`(() => {
    const existing = document.getElementById('__luna_annotate_overlay__');
    if (existing) existing.remove();
    const container = document.createElement('div');
    container.id = '__luna_annotate_overlay__';
    container.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    const entries = ${JSON.stringify(entries)};
    for (const entry of entries) {
      const resolved = window.__LUNA_BROWSER_AUTOMATION__?.resolve(entry.ref, entry.fingerprint);
      if (!resolved?.ok || !resolved.element?.getBoundingClientRect) continue;
      const rect = resolved.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;border:2px solid #f59e0b;background:rgba(245,158,11,0.08);box-sizing:border-box;';
      box.style.left = rect.left + 'px';
      box.style.top = rect.top + 'px';
      box.style.width = rect.width + 'px';
      box.style.height = rect.height + 'px';
      const badge = document.createElement('span');
      badge.textContent = entry.ref;
      badge.style.cssText = 'position:absolute;top:-16px;left:-2px;background:#f59e0b;color:#111;font:700 10px/14px monospace;padding:0 4px;border-radius:3px;white-space:nowrap;';
      box.appendChild(badge);
      container.appendChild(box);
    }
    (document.body || document.documentElement).appendChild(container);
    return true;
  })()`;
}

export const REMOVE_ANNOTATE_OVERLAY_SCRIPT = String.raw`(() => {
  document.getElementById('__luna_annotate_overlay__')?.remove();
  return true;
})()`;

function buildFillScript(metadata: BrowserRefMetadata, value: string): string {
  return String.raw`(() => {
    const resolved = ${buildResolveExpression(metadata)};
    if (!resolved.ok) return resolved;
    const element = resolved.element;
    element.scrollIntoView({ block: 'center', inline: 'center' });
    element.focus();
    const nextValue = ${JSON.stringify(value)};
    if ('value' in element) {
      const view = element.ownerDocument.defaultView;
      let prototype = null;
      if (element.tagName === 'INPUT') {
        prototype = view.HTMLInputElement.prototype;
      } else if (element.tagName === 'TEXTAREA') {
        prototype = view.HTMLTextAreaElement.prototype;
      }
      // Bypass instance setters so framework value trackers observe the input event as a change.
      if (prototype) Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, nextValue);
      else element.value = nextValue;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    }
    element.textContent = nextValue;
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: nextValue }));
    return { ok: true };
  })()`;
}

function buildSelectScript(metadata: BrowserRefMetadata, value: string): string {
  return String.raw`(() => {
    const resolved = ${buildResolveExpression(metadata)};
    if (!resolved.ok) return resolved;
    const element = resolved.element;
    element.scrollIntoView?.({ block: 'center', inline: 'center' });
    element.focus?.();
    const nextValue = ${JSON.stringify(value)};
    if ('value' in element) {
      element.value = nextValue;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    }
    return false;
  })()`;
}

function buildRuntimeElementExpression(metadata: BrowserRefMetadata): string {
  return String.raw`(() => {
    const resolved = ${buildResolveExpression(metadata)};
    if (!resolved.ok) return null;
    return resolved.element;
  })()`;
}

function buildResolveExpression(metadata: BrowserRefMetadata): string {
  return `window.__LUNA_BROWSER_AUTOMATION__?.resolve(${JSON.stringify(metadata.ref)}, ${JSON.stringify(metadata.fingerprint)}) ?? { ok: false, reason: 'stale_ref' }`;
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

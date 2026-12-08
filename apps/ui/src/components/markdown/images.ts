import { Image } from "react-native";
import { isWeb } from "@/constants/platform";
import { useMemo, useEffect, useId, useRef } from "react";
import { useFetchQueries } from "@/data/query";
import { createAssistantImageFileAcquisition } from "@/assistant-image/file-acquisition";
import {
  persistAttachmentFromBytes,
  resolveAttachmentPreviewUrl,
  releaseAttachmentPreviewUrl,
} from "@/attachments/service";
import { createAssistantImageAcquisitionCache } from "@/assistant-image/acquisition-cache";
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import { resolveAssistantImageSource } from "@/utils/assistant-image-source";
import type { DaemonClient } from "@getluna/client/internal/daemon-client";
import type { AttachmentMetadata } from "@/attachments/types";
import { resolveMarkdownPreviewImageSource } from "./image-source";
import { prepareMarkdownSource, type MarkdownDestinations } from "./source";
import { decodeMarkdownImage, getMarkdownImageStatus } from "./image-decoding";

const urls = createAssistantImageAcquisitionCache<{ uri: string; attachment: AttachmentMetadata }>({
  capacity: 500,
  onRetain: ({ uri, attachment }) => {
    const release = retainAttachmentForGarbageCollection(attachment.id);
    return () => {
      release();
      void releaseAttachmentPreviewUrl({ attachment, url: uri });
    };
  },
});

export interface MarkdownImageContext {
  client?: Pick<DaemonClient, "readFile"> | null;
  workspaceRoot?: string;
  serverId?: string;
  filePath?: string;
}

export function useMarkdownSource(
  text: string,
  context: MarkdownImageContext,
  links: {
    commandNames?: ReadonlySet<string>;
    forgeReferencePattern?: string;
    destinations?: MarkdownDestinations;
  } = {},
  /** Identity of this occurrence's image acquisitions. Defaults to one per call site. */
  occurrence?: string,
) {
  const ownOccurrence = useId();
  const occurrenceKey = occurrence ?? ownOccurrence;
  const { commandNames, forgeReferencePattern, destinations = "host" } = links;
  const httpsOnly = destinations === "https";
  const workspaceRoot = httpsOnly ? undefined : context.workspaceRoot;
  const prepared = useMemo(
    () =>
      prepareMarkdownSource(text, workspaceRoot, {
        supportsSvg: isWeb,
        commandNames,
        forgeReferencePattern,
        destinations,
      }),
    [text, workspaceRoot, commandNames, forgeReferencePattern, destinations],
  );
  const sources = useMemo(
    () => [...new Set(prepared.images.map((image) => image.source))],
    [prepared],
  );
  const acquisitions = useMemo(
    () =>
      sources.map((source) => {
        if (httpsOnly) return null;
        const resolved = resolveMarkdownPreviewImageSource({
          source,
          markdownPath: context.filePath ?? "",
          workspaceRoot: context.workspaceRoot,
        });
        return createAssistantImageFileAcquisition({
          port: context.client
            ? {
                readFile: (cwd, path) => context.client!.readFile(cwd, path),
                persist: persistAttachmentFromBytes,
              }
            : null,
          resolution: resolved
            ? resolveAssistantImageSource({
                source: resolved,
                workspaceRoot: context.workspaceRoot,
              })
            : null,
          serverId: context.serverId,
          occurrenceKey,
          unavailableMessage: "Image unavailable",
        });
      }),
    [
      sources,
      httpsOnly,
      context.filePath,
      context.workspaceRoot,
      context.client,
      context.serverId,
      occurrenceKey,
    ],
  );
  const results = useFetchQueries(
    acquisitions.map((acquisition, index) => ({
      queryKey: ["markdownImage", acquisition?.key ?? sources[index]],
      // A host that hasn't connected yet has no client. Its images stay pending until it does: the
      // key doesn't change when the client arrives, so a read that already failed would not run
      // again. Markdown with no host has no client to wait for and falls back to its alt text.
      enabled: acquisition !== null && (context.client != null || !context.serverId),
      immutableWhen: () => true,
      dataShape: "value",
      gcTime: 5 * 60_000,
      queryFn: async () => {
        if (!acquisition) throw new Error("No image acquisition");
        return urls.acquire(acquisition.key, async () => {
          const attachment = await acquisition.locate();
          const uri = await resolveAttachmentPreviewUrl(attachment);
          return { attachment, uri };
        });
      },
    })),
  );
  const retainedRef = useRef(new Map<string, { uri: string; release: () => void }>());
  const resolvedRetainEntries = results.flatMap((result, index) => {
    const acquisition = acquisitions[index];
    if (!result.data || !acquisition) return [];
    return [{ key: acquisition.key, value: result.data }];
  });
  const retainedSignature = resolvedRetainEntries
    .map((entry) => `${entry.key}\0${entry.value.uri}`)
    .join("\n");

  useEffect(() => {
    const nextKeys = new Map(resolvedRetainEntries.map((entry) => [entry.key, entry.value]));
    for (const [key, held] of retainedRef.current.entries()) {
      const next = nextKeys.get(key);
      if (!next || next.uri !== held.uri) {
        held.release();
        retainedRef.current.delete(key);
      }
    }
    for (const [key, value] of nextKeys.entries()) {
      if (!retainedRef.current.has(key)) {
        const retained = urls.acquireRetained(key, async () => value);
        retainedRef.current.set(key, { uri: value.uri, release: retained.release });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retainedSignature captures every active (key, uri) pair.
  }, [retainedSignature]);

  useEffect(
    () => () => {
      for (const held of retainedRef.current.values()) {
        held.release();
      }
      retainedRef.current.clear();
    },
    [],
  );
  const resolved = new Map<string, string>();
  results.forEach((result, index) => {
    if (result.data) resolved.set(sources[index]!, result.data.uri);
  });
  const displayUrls = sources.map(
    (source) =>
      resolved.get(source) ?? (/^(https?:|data:|blob:)/i.test(source) ? source : undefined),
  );
  const decoded = useFetchQueries(
    displayUrls.map((uri, index) => ({
      queryKey: ["markdownImageDecode", occurrenceKey, uri ?? sources[index]],
      refetchOnReconnect: true,
      enabled: uri !== undefined,
      immutableWhen: () => true,
      dataShape: "value",
      gcTime: 5 * 60_000,
      queryFn: () => {
        if (!uri) throw new Error("No image URL to decode");
        return decodeMarkdownImage(uri, Image.getSize);
      },
    })),
  );
  const statuses = sources.map((_source, index) =>
    getMarkdownImageStatus({
      canAcquire: acquisitions[index] !== null,
      url: displayUrls[index],
      acquisitionFailed: results[index].isError,
      decodeFailed: decoded[index].isError,
      decoded: decoded[index].data === true,
    }),
  );
  const unavailableImages = new Set(
    sources.filter((_source, index) => statuses[index] === "unavailable"),
  );
  const pendingImages = new Set(sources.filter((_source, index) => statuses[index] === "pending"));
  return {
    markdown: prepared.render(resolved, unavailableImages, pendingImages),
    linkRecognition: prepared.linkRecognition,
    linkSource: prepared.linkSource,
    imageSources: Object.fromEntries([...resolved].map(([source, url]) => [url, source])),
  };
}

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { within } from "@testing-library/dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserMessage } from "./message";
import { ImageAttachmentPill } from "@/composer";
import type { AttachmentMetadata } from "@/attachments/types";

vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: () => ({ status: "ready", url: "data:image/png;base64,AA==" }),
}));

const image: AttachmentMetadata = {
  id: "one",
  mimeType: "image/png",
  storageType: "web-indexeddb",
  storageKey: "one",
  fileName: "capture.png",
  createdAt: 0,
};
const attachment = { kind: "image" as const, metadata: image };
let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;
beforeEach(() => {
  vi.stubGlobal("React", React);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  queryClient = new QueryClient();
});
afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  container.remove();
});

describe("image cards", () => {
  it("renders a clickable card for a valid marker and preserves an orphan and invalid marker", () => {
    const orphan = { ...image, id: "two", storageKey: "two" };
    act(() =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <UserMessage
            itemId="m"
            message="before [Image #1] after [Image #3]"
            images={[image, orphan]}
            timestamp={0}
          />
        </QueryClientProvider>,
      ),
    );
    const view = within(container);
    const card = view.getByTestId("inline-image-card");
    expect(card.getAttribute("role")).toBe("button");
    expect(view.queryByText("Image 1")).toBeNull();
    expect(view.getByText(/\[Image #3\]/)).toBeTruthy();
    expect(view.getAllByTestId("orphan-image")).toHaveLength(1);
    act(() => card.click());
    expect(within(document.body).getByTestId("attachment-lightbox")).toBeTruthy();
  });

  it("shows the image name and calls the existing removal handler", () => {
    const onRemove = vi.fn();
    act(() =>
      root.render(
        <ImageAttachmentPill
          attachment={attachment}
          index={3}
          disabled={false}
          onOpen={vi.fn()}
          onRemove={onRemove}
          openLabel="Open"
          removeLabel="Remove"
        />,
      ),
    );
    const view = within(container);
    expect(view.getByText("capture.png")).toBeTruthy();
    act(() => view.getByLabelText("Remove").click());
    expect(onRemove).toHaveBeenCalledWith(3);
  });
});

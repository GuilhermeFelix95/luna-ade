import { describe, expect, it } from "vitest";
import {
  formatImageMarker,
  removeImageMarker,
  renumberMarkersAfterRemoval,
  splitTextByImageMarkers,
} from "./image-markers";

describe("image markers", () => {
  it("formats the marker with a 1-based number", () => {
    expect(formatImageMarker(1)).toBe("[Image #1]");
  });

  it("splits text into text and image segments at the exact position", () => {
    expect(splitTextByImageMarkers("a [Image #1] b [Image #2] c", 2)).toEqual([
      { type: "text", text: "a " },
      { type: "image", index: 1 },
      { type: "text", text: " b " },
      { type: "image", index: 2 },
      { type: "text", text: " c" },
    ]);
  });

  it("keeps markers without a matching image as plain text", () => {
    expect(splitTextByImageMarkers("x [Image #3]", 2)).toEqual([
      { type: "text", text: "x [Image #3]" },
    ]);
  });

  it("returns one text segment when there are no markers", () => {
    expect(splitTextByImageMarkers("plain", 1)).toEqual([{ type: "text", text: "plain" }]);
  });

  it("removes a marker and its leading space without touching the others", () => {
    expect(removeImageMarker("a [Image #1] b [Image #2]", 1)).toBe("a b [Image #2]");
  });

  it("renumbers later markers when an image is removed", () => {
    expect(renumberMarkersAfterRemoval("a [Image #1] b [Image #2] c [Image #3]", 2)).toBe(
      "a [Image #1] b c [Image #2]",
    );
  });
});

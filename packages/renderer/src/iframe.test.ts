import { describe, expect, it } from "vitest";
import { isViewMounted } from "./iframe.js";

const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");

describe("isViewMounted", () => {
  it("waits for an empty #root to be filled", () => {
    expect(isViewMounted(parse('<div id="root"></div>'))).toBe(false);
    expect(isViewMounted(parse('<div id="root"><p>hi</p></div>'))).toBe(true);
  });

  it("treats a view that mounts elsewhere as mounted once its body has content", () => {
    expect(isViewMounted(parse('<main id="app"><p>hi</p></main>'))).toBe(true);
  });
});

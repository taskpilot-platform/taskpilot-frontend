import { afterEach, describe, expect, it, vi } from "vitest";

import { scrollToCenterInParent } from "@/lib/scroll";

function makeScroller(overflowY: string, scrollHeight: number, clientHeight: number) {
  const el = document.createElement("div");
  el.style.overflowY = overflowY;
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
  el.scrollTo = vi.fn() as unknown as typeof el.scrollTo;
  return el;
}

function rect(top: number, height: number): DOMRect {
  return { top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) };
}

describe("scrollToCenterInParent", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("scrolls only the nearest scrollable ancestor and leaves outer ones untouched", () => {
    const outer = makeScroller("auto", 3000, 800);
    const inner = makeScroller("auto", 2000, 600);
    const target = document.createElement("div");
    outer.appendChild(inner);
    inner.appendChild(target);
    document.body.appendChild(outer);

    inner.scrollTop = 100;
    inner.getBoundingClientRect = () => rect(50, 600);
    target.getBoundingClientRect = () => rect(450, 100);

    scrollToCenterInParent(target, "auto");

    // offset = 450 - 50 + 100 = 500; centered => 500 - (600 - 100) / 2 = 250
    expect(inner.scrollTo).toHaveBeenCalledWith({ top: 250, behavior: "auto" });
    expect(outer.scrollTo).not.toHaveBeenCalled();
  });

  it("does nothing when no ancestor can scroll", () => {
    const wrapper = makeScroller("visible", 500, 500);
    const target = document.createElement("div");
    wrapper.appendChild(target);
    document.body.appendChild(wrapper);

    scrollToCenterInParent(target);

    expect(wrapper.scrollTo).not.toHaveBeenCalled();
  });
});

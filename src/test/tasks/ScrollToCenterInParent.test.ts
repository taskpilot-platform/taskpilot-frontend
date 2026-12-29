import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buttonVariants } from "@/components/ui/buttonVariants";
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

describe("single-scroll layout containing-block invariants", () => {
  const srcRoot = resolve(__dirname, "../..");

  it("anchors sr-only spans inside Button via relative positioning", () => {
    expect(buttonVariants()).toContain("relative");
  });

  it("keeps MainLayout shell and main element positioned as containing blocks", () => {
    const mainLayout = readFileSync(resolve(srcRoot, "layouts/MainLayout.tsx"), "utf8");
    expect(mainLayout).toMatch(/className="relative flex h-screen overflow-hidden bg-background text-foreground"/);
    expect(mainLayout).toMatch(/<main\s+ref=\{mainRef\}\s+className="relative flex-1 min-h-0 flex flex-col overflow-y-auto pt-14 md:pt-0"/);
  });

  it("prevents redundant page-level overflow-y-auto nesting on TaskDetailPage and ProjectSettingsPage", () => {
    const taskDetail = readFileSync(resolve(srcRoot, "pages/TaskDetailPage.tsx"), "utf8");
    const projectSettings = readFileSync(resolve(srcRoot, "pages/ProjectSettingsPage.tsx"), "utf8");
    expect(taskDetail).not.toContain("overflow-y-auto");
    expect(projectSettings).not.toContain("overflow-y-auto");
  });
});

function isVerticallyScrollable(element: HTMLElement) {
  const { overflowY } = window.getComputedStyle(element);
  return (
    (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
    element.scrollHeight > element.clientHeight
  );
}

export function findScrollParent(element: HTMLElement): HTMLElement | null {
  let current = element.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    if (isVerticallyScrollable(current)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

/**
 * Centers `target` inside its nearest scrollable ancestor only.
 * Unlike `Element.scrollIntoView`, it never scrolls outer containers
 * (layout shell, body), so the surrounding UI stays in place.
 */
export function scrollToCenterInParent(target: HTMLElement, behavior: ScrollBehavior = "smooth") {
  const container = findScrollParent(target);
  if (!container) {
    return;
  }

  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const offsetInContainer = targetRect.top - containerRect.top + container.scrollTop;
  const top = offsetInContainer - (container.clientHeight - targetRect.height) / 2;

  container.scrollTo({ top: Math.max(0, top), behavior });
}

export function injectWaitForOpenai(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const target = doc.querySelector('script[type="module"]#dev-view-entry');

  if (!target) {
    return html;
  }

  const waitForOpenAIText = `
  const waitForOpenAI = () => new Promise((resolve, reject) => {
    if (typeof window === "undefined") { reject(new Error("window is not available")); return; }
    if ("openai" in window && window.openai != null) { resolve(); return; }
    Object.defineProperty(window, "openai", {
      configurable: true,
      enumerable: true,
      get() { return undefined; },
      set(value) {
        Object.defineProperty(window, "openai", {
          configurable: true,
          enumerable: true,
          writable: true,
          value,
        });
        resolve();
      },
    });
  });
  `;

  target.textContent = `
  ${waitForOpenAIText}
  await waitForOpenAI();
  ${target.textContent}
  `;

  return doc.head.innerHTML + doc.body.innerHTML;
}

export const measureIframeHeight = (
  iframe: HTMLIFrameElement,
  container: HTMLDivElement | null,
) => {
  const doc = iframe.contentDocument;
  if (!doc?.body) {
    return 0;
  }

  const parentEl = container?.parentElement;
  const parentH = parentEl?.clientHeight ?? 0;
  // Before layout, the scroll parent can report 0 — do not clamp to 0 or we never commit height.
  const maxH = parentH > 0 ? parentH : Number.POSITIVE_INFINITY;

  const root = doc.getElementById("root");
  const contentWindow = doc.defaultView;
  if (!contentWindow) {
    return 0;
  }
  if (!root) {
    // Views that don't mount into #root: measure the body itself.
    return Math.min(
      doc.body.getBoundingClientRect().bottom +
        contentWindow.scrollY +
        parseFloat(contentWindow.getComputedStyle(doc.body).marginBottom) +
        spaceBelow(contentWindow, doc.documentElement),
      maxH,
    );
  }

  // Measure from #root rather than the document: a body stretched to the
  // viewport (min-h-screen, height: 100%) reports the iframe's own height back
  // and the widget can never shrink. `bottom` is viewport-relative, so it already
  // includes whatever margin and padding html/body put above #root; scrollY
  // corrects it if the document happens to be scrolled during measurement.
  const rootBottom =
    root.getBoundingClientRect().bottom + contentWindow.scrollY;

  // #root's box stops at its own edge. Add the margin, padding and border that
  // html/body reserve below it (the UA default body margin, or an app's own
  // body padding), otherwise that space overflows and the iframe scrolls.
  const spaceBelowRoot =
    spaceBelow(contentWindow, doc.body) +
    spaceBelow(contentWindow, doc.documentElement);

  return Math.min(rootBottom + spaceBelowRoot, maxH);
};

const spaceBelow = (contentWindow: Window, element: Element) => {
  const { paddingBottom, borderBottomWidth, marginBottom } =
    contentWindow.getComputedStyle(element);
  return (
    parseFloat(paddingBottom) +
    parseFloat(borderBottomWidth) +
    parseFloat(marginBottom)
  );
};

/**
 * Skybridge views render into an empty #root: wait for it to fill. Other
 * views count as mounted as soon as their body has content.
 */
export const isViewMounted = (doc: Document) => {
  const root = doc.getElementById("root");
  const mountPoint = root ?? doc.body;
  return Boolean(mountPoint && mountPoint.childNodes.length > 0);
};

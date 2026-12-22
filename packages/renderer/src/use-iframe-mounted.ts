import { useEffect, useState } from "react";
import { isViewMounted } from "./iframe.js";

export const useIframeMounted = ({
  iframeRef,
  documentKey,
}: {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  documentKey: string;
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(false);
    if (!documentKey) {
      return;
    }
    const doc = iframeRef.current?.contentDocument;
    if (!doc) {
      return;
    }

    if (isViewMounted(doc)) {
      setMounted(true);
      return;
    }

    const observer = new MutationObserver(() => {
      if (isViewMounted(doc)) {
        setMounted(true);
        observer.disconnect();
      }
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, [iframeRef, documentKey]);

  return mounted;
};

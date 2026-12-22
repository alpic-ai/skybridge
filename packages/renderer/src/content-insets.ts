import { createContext, type RefObject, useContext, useEffect } from "react";

type ContentInsets = { top: number; bottom: number };

export const ContentInsetsContext = createContext<ContentInsets | null>(null);

export const useContentInsets = ({
  iframeRef,
  documentKey,
}: {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  documentKey: string;
}) => {
  const insets = useContext(ContentInsetsContext);
  const top = insets?.top ?? 0;
  const bottom = insets?.bottom ?? 0;

  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc || !documentKey || (top === 0 && bottom === 0)) {
      return;
    }
    const style = doc.createElement("style");
    style.textContent = `html { box-sizing: border-box !important; padding-top: ${top}px !important; padding-bottom: ${bottom}px !important; }`;
    doc.head.appendChild(style);
    return () => style.remove();
  }, [iframeRef, documentKey, top, bottom]);
};

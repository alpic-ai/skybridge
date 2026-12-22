import { createContext, type RefObject, useContext, useEffect } from "react";

type ContentInsets = { top: number; bottom: number };

/** Space a shell's floating chrome covers, which the view scrolls under. */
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
    const root = iframeRef.current?.contentDocument?.documentElement;
    if (!root || !documentKey || (top === 0 && bottom === 0)) {
      return;
    }
    const styles = {
      "box-sizing": "border-box",
      "padding-top": `${top}px`,
      "padding-bottom": `${bottom}px`,
    };
    for (const [name, value] of Object.entries(styles)) {
      root.style.setProperty(name, value);
    }
    return () => {
      for (const name of Object.keys(styles)) {
        root.style.removeProperty(name);
      }
    };
  }, [iframeRef, documentKey, top, bottom]);
};

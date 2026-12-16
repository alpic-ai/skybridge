import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { Theme } from "skybridge/web";
import { PHONE_VIEWPORT } from "../phone-viewport.js";

const FRAME_MARGIN_X = 24;
const FRAME_MARGIN_Y = 44;

const frameColors = {
  light: { backdrop: "#e8e8e6", label: "#6f6f6f" },
  dark: { backdrop: "#111110", label: "#8f8f8f" },
};

export const PhoneFrame = ({
  theme,
  children,
}: {
  theme: Theme;
  children: ReactNode;
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) {
      return;
    }
    const update = () => {
      const { width, height } = wrapper.getBoundingClientRect();
      setScale(
        Math.min(
          1,
          (width - FRAME_MARGIN_X) / PHONE_VIEWPORT.width,
          (height - FRAME_MARGIN_Y) / PHONE_VIEWPORT.height,
        ),
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="flex h-full min-h-0 w-full flex-col items-center justify-center overflow-hidden"
      style={{ backgroundColor: frameColors[theme].backdrop }}
    >
      <div
        className="pb-1.5 font-mono text-xs"
        style={{ color: frameColors[theme].label }}
      >
        {PHONE_VIEWPORT.width} × {PHONE_VIEWPORT.height}
      </div>
      <div
        style={{
          width: PHONE_VIEWPORT.width * scale,
          height: PHONE_VIEWPORT.height * scale,
        }}
      >
        <div
          className="overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.2)]"
          style={{
            width: PHONE_VIEWPORT.width,
            height: PHONE_VIEWPORT.height,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

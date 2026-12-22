import type { ReactNode } from "react";
import type { RequestDisplayMode, Theme } from "skybridge/web";
import type { DisplayMode } from "../host.js";

export type Device = "desktop" | "mobile";

export type ShellProps = {
  children?: ReactNode;
  theme: Theme;
  displayMode: DisplayMode;
  device: Device;
  onDisplayModeChange: (mode: DisplayMode) => void;
  appName?: string;
  appIconUrl?: string;
};

export type ChatgptShellProps = ShellProps & {
  /**
   * The view's `openai/ui` `preferredDisplayMode`. On mobile, a view that
   * prefers fullscreen shows as an "Open" button until it is opened.
   */
  preferredDisplayMode?: RequestDisplayMode;
};

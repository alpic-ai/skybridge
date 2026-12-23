import type { ReactNode } from "react";
import type { RequestDisplayMode, Theme } from "skybridge/web";
import type { DisplayMode } from "../host.js";

export type Device = "desktop" | "mobile";

export type ShellProps = {
  children?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  theme: Theme;
  displayMode: DisplayMode;
  device: Device;
  onDisplayModeChange: (mode: DisplayMode) => void;
  appName?: string;
  appIconUrl?: string;
};

export type ChatgptShellProps = ShellProps & {
  preferredDisplayMode?: RequestDisplayMode;
};

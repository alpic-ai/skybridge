import {
  type ComponentType,
  type CSSProperties,
  type SVGProps,
  useEffect,
  useRef,
} from "react";
import type { Theme } from "skybridge/web";
import { cn } from "../cn.js";
import { ContentInsetsContext } from "../content-insets.js";
import {
  AgentRobotIcon,
  BlossomIcon,
  BooksIcon,
  ChatBubbleIcon,
  CodexIcon,
  ComposeIcon,
  CrossIcon,
  DotsIcon,
  ExpandIcon,
  FolderIcon,
  MenuIcon,
  MicrophoneIcon,
  PluginsIcon,
  PlusIcon,
  SearchIcon,
  SidebarIcon,
  SkillsIcon,
  TasksIcon,
  VoiceIcon,
} from "./chatgpt-icons.js";
import type { ChatgptShellProps } from "./types.js";

const MOBILE_FULLSCREEN_INSETS = { top: 72, bottom: 92 };

export const FONT_STACK =
  'ui-sans-serif, -apple-system, system-ui, "Segoe UI", Helvetica, "Apple Color Emoji", Arial, sans-serif';

const shellThemes: Record<Theme, Record<string, string>> = {
  light: {
    "--main-surface-primary": "#fcfcfc",
    "--sidebar-surface": "#fcfcfc",
    "--message-surface": "#e9e9e980",
    "--composer-surface-primary": "#fff",
    "--text-primary": "#0d0d0d",
    "--text-secondary": "#5d5d5d",
    "--text-tertiary": "#8f8f8f",
    "--border-default": "#0000001a",
    "--bg-elevated-primary": "#fff",
    "--sidebar-surface-secondary": "#ececec",
  },
  dark: {
    "--main-surface-primary": "#000",
    "--sidebar-surface": "#000",
    "--message-surface": "#323232d9",
    "--composer-surface-primary": "#212121",
    "--text-primary": "#fff",
    "--text-secondary": "#cdcdcd",
    "--text-tertiary": "#afafaf",
    "--border-default": "#ffffff26",
    "--bg-elevated-primary": "#1b1b1b",
    "--sidebar-surface-secondary": "#303030",
  },
};

function Bar({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-md bg-[color-mix(in_oklab,var(--text-primary)_10%,transparent)]",
        className,
      )}
    />
  );
}

const navItems: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
}[] = [
  { icon: ComposeIcon, label: "New chat" },
  { icon: FolderIcon, label: "Projects" },
  { icon: TasksIcon, label: "Tasks" },
  { icon: BooksIcon, label: "Library" },
  { icon: PluginsIcon, label: "Plugins" },
  { icon: AgentRobotIcon, label: "Agents" },
  { icon: CodexIcon, label: "Codex" },
  { icon: SkillsIcon, label: "GPTs" },
];
const historyRowWidths = [
  "w-[85%]",
  "w-[70%]",
  "w-[78%]",
  "w-[62%]",
  "w-[82%]",
  "w-[68%]",
  "w-[75%]",
  "w-[60%]",
];

const floatingClass =
  "border border-(--border-default) bg-[color-mix(in_oklab,var(--bg-elevated-primary)_80%,transparent)] shadow-[0_4px_16px_rgba(0,0,0,0.06)] backdrop-blur-md";

function AppIcon({ src, className }: { src?: string; className?: string }) {
  return src ? (
    <img src={src} alt="" className={cn("object-contain", className)} />
  ) : (
    <Bar className={className} />
  );
}

function MobileHeader({
  appName,
  onClose,
}: {
  appName?: string;
  onClose?: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-3">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-24 bg-linear-to-b from-(--main-surface-primary) to-transparent backdrop-blur-xs [mask-image:linear-gradient(black_50%,transparent)]"
      />
      {onClose ? (
        <button
          type="button"
          aria-label="Exit fullscreen"
          onClick={onClose}
          className={cn(
            "pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full",
            floatingClass,
          )}
        >
          <CrossIcon className="size-6" />
        </button>
      ) : (
        <div
          aria-hidden
          className={cn(
            "flex size-11 items-center justify-center rounded-full",
            floatingClass,
          )}
        >
          <MenuIcon className="size-6" />
        </div>
      )}
      {onClose && (
        <div className="absolute inset-x-32 flex justify-center">
          {appName ? (
            <span className="truncate font-semibold text-[17px]">
              {appName}
            </span>
          ) : (
            <Bar className="h-4 w-24" />
          )}
        </div>
      )}
      <div
        aria-hidden
        className={cn(
          "flex h-11 items-center gap-8 rounded-full px-3.5",
          floatingClass,
        )}
      >
        <VoiceIcon className="size-5" />
        <DotsIcon className="size-6" />
      </div>
    </div>
  );
}

function MobileComposer({ placeholder }: { placeholder: string }) {
  return (
    <div
      className={cn(
        "flex h-[46px] items-center rounded-full px-3.5 text-[17px]",
        floatingClass,
      )}
    >
      <PlusIcon className="size-5 shrink-0" />
      <span className="flex-1 text-center text-(--text-tertiary)">
        {placeholder}
      </span>
      <MicrophoneIcon className="size-6 shrink-0" />
    </div>
  );
}

function Launcher({
  appName = "app",
  appIconUrl,
  onOpen,
}: {
  appName?: string;
  appIconUrl?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-[58px] w-full cursor-pointer items-center gap-2 rounded-full border border-(--border-default) bg-(--bg-elevated-primary) pr-6 pl-4 text-left text-[17px]"
    >
      <AppIcon src={appIconUrl} className="size-6 shrink-0 rounded-md" />
      <span className="min-w-0 flex-1 truncate">Open {appName}</span>
      <ExpandIcon className="size-5 shrink-0 text-(--text-secondary)" />
    </button>
  );
}

function DesktopComposer() {
  return (
    <div className="flex h-[52px] items-center gap-3 rounded-full border border-(--border-default) bg-(--composer-surface-primary) px-4 shadow-[0_4px_16px_rgba(0,0,0,0.06)]">
      <PlusIcon className="size-5 shrink-0" />
      <span className="flex-1 text-(--text-tertiary)">Ask ChatGPT</span>
      <MicrophoneIcon className="size-6 shrink-0" />
      <div className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-(--text-primary) text-(--main-surface-primary)">
        <VoiceIcon className="size-5.5" />
      </div>
    </div>
  );
}

function UserPill({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "h-11 w-2/5 self-end rounded-3xl bg-(--message-surface)",
        className,
      )}
    />
  );
}

export function ChatgptShell({
  children,
  before,
  after,
  theme,
  displayMode,
  device,
  onDisplayModeChange,
  appName,
  appIconUrl,
  preferredDisplayMode,
}: ChatgptShellProps) {
  const isMobile = device === "mobile";
  const isPip = displayMode === "pip";
  const isFullscreen = displayMode === "fullscreen";
  const isModal = displayMode === "modal";
  const isSplit = isFullscreen && !isMobile;
  const isLauncher =
    isMobile &&
    displayMode === "inline" &&
    preferredDisplayMode === "fullscreen";
  const scrollerRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const thread = threadRef.current;
    if (!scroller || !thread) {
      return;
    }
    const pinToBottom = () => {
      scroller.scrollTop = scroller.scrollHeight;
    };
    pinToBottom();
    const observer = new ResizeObserver(pinToBottom);
    observer.observe(thread);
    const unpin = () => observer.disconnect();
    const unpinEvents = ["wheel", "touchstart", "pointerdown"] as const;
    for (const event of unpinEvents) {
      scroller.addEventListener(event, unpin, { once: true, passive: true });
    }
    return () => {
      observer.disconnect();
      for (const event of unpinEvents) {
        scroller.removeEventListener(event, unpin);
      }
    };
  }, []);

  return (
    <div
      className="@container/shell relative isolate flex h-full w-full overflow-hidden bg-(--main-surface-primary) text-(--text-primary)"
      style={{ fontFamily: FONT_STACK, ...shellThemes[theme] } as CSSProperties}
    >
      <aside
        aria-hidden
        className={cn(
          "h-full shrink-0 cursor-not-allowed border-(--border-default) border-r bg-(--sidebar-surface) @max-[640px]/shell:hidden",
          isFullscreen ? "w-[52px]" : "w-[260px]",
          isMobile && "hidden",
        )}
      >
        <div
          className={cn(
            "h-full flex-col px-1.5 pb-2",
            isFullscreen ? "hidden" : "flex",
          )}
        >
          <div className="flex h-[52px] shrink-0 items-center justify-between pr-2.5 pl-3">
            <span className="font-semibold text-base">ChatGPT</span>
            <div className="flex items-center gap-4 text-(--text-secondary)">
              <SearchIcon className="size-5" />
              <SidebarIcon className="size-5" />
            </div>
          </div>
          {navItems.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-sm leading-5"
            >
              <Icon className="size-5 shrink-0" />
              <span>{label}</span>
            </div>
          ))}
          <Bar className="mt-6 mb-2 ml-2 h-3 w-14" />
          {historyRowWidths.map((width) => (
            <div key={width} className="px-2 py-2">
              <Bar className={cn("h-3.5", width)} />
            </div>
          ))}
          <div className="mt-auto flex items-center gap-2 px-2 py-2">
            <Bar className="size-8 rounded-full" />
            <div className="flex flex-col gap-1.5">
              <Bar className="h-3 w-24" />
              <Bar className="h-2.5 w-16" />
            </div>
          </div>
        </div>
        <div
          className={cn(
            "h-full flex-col items-center gap-5 py-4",
            isFullscreen ? "flex" : "hidden",
          )}
        >
          <BlossomIcon className="size-6" />
          <ComposeIcon className="mt-4 size-5" />
          <SearchIcon className="size-5" />
          <ChatBubbleIcon className="size-5" />
          <BooksIcon className="size-5" />
          <Bar className="mt-auto size-8 rounded-full" />
        </div>
      </aside>
      <div className="relative flex h-full min-w-0 flex-1 flex-col">
        {isMobile && (
          <MobileHeader
            appName={appName}
            onClose={
              isFullscreen ? () => onDisplayModeChange("inline") : undefined
            }
          />
        )}
        <div
          ref={scrollerRef}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto",
            (isPip || isModal) && "[container-type:size]",
            isSplit && "w-[36%]",
          )}
        >
          <div
            ref={threadRef}
            className={cn(
              "mx-auto flex w-full max-w-[768px] flex-col px-4 py-6",
              isMobile && "pt-20",
            )}
          >
            {before ?? (
              <>
                {[
                  ["w-[92%]", "w-[80%]", "w-[55%]"],
                  ["w-[88%]", "w-[76%]", "w-[50%]"],
                  ["w-[95%]", "w-[70%]", "w-[62%]"],
                ].map((widths, index) => (
                  <div
                    key={widths[0]}
                    className={cn("flex flex-col", index > 0 && "mt-10")}
                  >
                    <UserPill />
                    <div className="mt-6 flex flex-col gap-3">
                      {widths.map((width) => (
                        <Bar key={width} className={cn("h-4", width)} />
                      ))}
                    </div>
                  </div>
                ))}
                <UserPill className="mt-10" />
                <Bar className="mt-6 h-4 w-40" />
                <div
                  className={cn(
                    "mt-6 flex items-center gap-2",
                    isLauncher && "hidden",
                  )}
                >
                  <AppIcon src={appIconUrl} className="size-5 rounded-md" />
                  {appName ? (
                    <span className="text-(--text-secondary) text-sm">
                      {appName}
                    </span>
                  ) : (
                    <Bar className="h-4 w-[110px]" />
                  )}
                </div>
              </>
            )}
            {isLauncher && (
              <div className="mt-6">
                <Launcher
                  appName={appName}
                  appIconUrl={appIconUrl}
                  onOpen={() => onDisplayModeChange("fullscreen")}
                />
              </div>
            )}
            <div
              className={cn(
                "relative mt-3 w-full",
                !isPip &&
                  !isFullscreen &&
                  !isModal &&
                  !isMobile &&
                  "-mx-4 w-[calc(100%+2rem)]",
                isPip &&
                  "absolute top-4 left-1/2 z-30 mt-0 w-[min(768px,calc(100%-32px))] translate-x-[calc(-50%-8px)] rounded-3xl border border-(--border-default) bg-(--main-surface-primary) shadow-[0_8px_32px_rgba(0,0,0,0.12)]",
                isLauncher && "hidden",
                isFullscreen &&
                  "absolute inset-y-0 right-0 z-20 mt-0 flex flex-col bg-(--bg-elevated-primary)",
                isSplit && "w-[64%] border-(--border-default) border-l",
                isModal && "absolute inset-0 z-30 mt-0",
              )}
            >
              {isSplit ? (
                <div className="flex h-[52px] shrink-0 items-center gap-2 border-(--border-default) border-b px-4">
                  <AppIcon src={appIconUrl} className="size-5 rounded-md" />
                  {appName ? (
                    <span className="truncate text-sm">{appName}</span>
                  ) : (
                    <Bar className="h-4 w-28" />
                  )}
                  <button
                    type="button"
                    aria-label="Exit fullscreen"
                    onClick={() => onDisplayModeChange("inline")}
                    className="-mr-2 ml-auto flex size-9 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[color-mix(in_oklab,var(--text-primary)_5%,transparent)]"
                  >
                    <CrossIcon className="size-5" />
                  </button>
                </div>
              ) : null}
              {isPip ? (
                <button
                  type="button"
                  aria-label="Exit picture-in-picture"
                  onClick={() => onDisplayModeChange("inline")}
                  className="-top-2.5 -left-2.5 absolute z-10 flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#414141] text-white"
                >
                  <CrossIcon className="size-4.5" />
                </button>
              ) : null}
              {isModal ? (
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => onDisplayModeChange("inline")}
                  className="absolute top-4 right-4 z-40 flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#414141] text-white"
                >
                  <CrossIcon className="size-4.5" />
                </button>
              ) : null}
              <div
                className={cn(
                  "w-full",
                  isPip && "max-h-[80cqh] overflow-y-auto rounded-3xl",
                  isFullscreen && "min-h-0 flex-1",
                  isModal && "h-full min-h-0",
                  isMobile &&
                    !isPip &&
                    !isFullscreen &&
                    !isModal &&
                    "overflow-hidden rounded-xl border border-(--border-default)",
                )}
              >
                <ContentInsetsContext.Provider
                  value={
                    isMobile && isFullscreen ? MOBILE_FULLSCREEN_INSETS : null
                  }
                >
                  {children ?? <Bar className="h-96 w-full rounded-2xl" />}
                </ContentInsetsContext.Provider>
              </div>
            </div>
            {after ?? (
              <>
                <div className="mt-6 border-(--border-default) border-t" />
                <div className="mt-6 flex flex-col gap-3">
                  <Bar className="h-4 w-[95%]" />
                  <Bar className="h-4 w-[88%]" />
                  <Bar className="h-4 w-[60%]" />
                </div>
                <div className="mt-4 flex items-center gap-3 pb-4">
                  <Bar className="size-4 rounded-full" />
                  <Bar className="size-4 rounded-full" />
                  <Bar className="size-4 rounded-full" />
                  <Bar className="size-4 rounded-full" />
                </div>
              </>
            )}
          </div>
        </div>
        <div
          aria-hidden
          className={cn(
            "w-full cursor-not-allowed px-4",
            isMobile ? "pb-4" : "pb-6",
            isMobile && isFullscreen
              ? "pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-linear-to-t from-(--main-surface-primary) to-transparent pt-4 pb-6"
              : "shrink-0",
            isSplit && "w-[36%]",
          )}
        >
          {isMobile && isFullscreen && (
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-(--text-tertiary) opacity-60" />
          )}
          <div className="mx-auto w-full max-w-[768px]">
            {isMobile ? (
              <MobileComposer
                placeholder={isFullscreen ? "Continue" : "Send a message"}
              />
            ) : (
              <DesktopComposer />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

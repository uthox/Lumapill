import { convertFileSrc, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { startDrag } from "@crabnebula/tauri-plugin-drag";

export type FileDrop = { type: "enter" | "leave" } | { type: "drop"; paths: string[] };

export interface Bridge {
  invoke<T = void>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<() => void>;
  fileUrl(path: string): string;
  onFileDrop(handler: (drop: FileDrop) => void): Promise<() => void>;
  dragOut(path: string): Promise<void>;
}

const tauriBridge: Bridge = {
  invoke: (command, args) => tauriInvoke(command, args),
  listen: (event, handler) => tauriListen(event, (e) => handler(e.payload as never)),
  fileUrl: (path) => convertFileSrc(path),
  onFileDrop: (handler) =>
    getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "enter") handler({ type: "enter" });
      else if (payload.type === "leave") handler({ type: "leave" });
      else if (payload.type === "drop") handler({ type: "drop", paths: payload.paths });
    }),
  dragOut: async (path) => {
    const icon = await tauriInvoke<string>("drag_preview");
    await startDrag({ item: [path], icon });
  },
};

export const isNative = "__TAURI_INTERNALS__" in window;

export let bridge: Bridge = tauriBridge;

/** `npm run dev` in a normal browser gets a fake backend, so the UI can be designed without Windows APIs. */
export async function initBridge() {
  if (!isNative && import.meta.env.DEV) {
    bridge = (await import("./mock")).mockBridge();
  }
}

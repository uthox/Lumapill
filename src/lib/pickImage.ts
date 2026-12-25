import { bridge } from "./bridge";
import { hold, showToast, getState } from "./store";

/** Native file dialog → copy in %APPDATA%\DynamicIsland\media → its path. */
export async function pickImage(slot: "icon" | "background" | "avatar"): Promise<string | null> {
  const release = hold();
  try {
    return await bridge.invoke<string | null>("pick_image", { slot });
  } catch (error) {
    const ru = getState().config.language === "ru";
    showToast({
      kind: "text",
      text: String(error) === "too-big" ? (ru ? "Картинка больше 15 МБ" : "The picture is larger than 15 MB") : ru ? "Не удалось загрузить картинку" : "Could not load that picture",
    }, 3000);
    return null;
  } finally {
    window.setTimeout(release, 800);
  }
}

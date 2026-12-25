import { createRoot } from "react-dom/client";
import App from "./App";
import { initBridge, isNative } from "./lib/bridge";
import "./styles.css";

if (isNative) {
  // a desktop widget should not offer "Reload" or "Inspect"
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

void initBridge().then(() => createRoot(document.getElementById("root")!).render(<App />));

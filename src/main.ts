import { resolveMode } from "./shared/routes";
import "./styles.css";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app");

const mode = resolveMode(window.location);
if (mode === "tv") {
  void import("./tv/tvApp").then(({ startTv }) => startTv(root));
} else if (mode === "phone") {
  void import("./phone/phoneApp").then(({ startPhone }) => startPhone(root));
} else {
  void import("./mirror/mirrorApp").then(({ startMirror }) => startMirror(root));
}

import { startHome } from "./home";
import "./styles.css";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("Missing #app");

const path = window.location.pathname.replace(/\/$/, "") || "/";
if (path === "/tv") {
  void import("./tv/tvApp").then(({ startTv }) => startTv(root));
} else if (path === "/phone") {
  void import("./phone/phoneApp").then(({ startPhone }) => startPhone(root));
} else {
  startHome(root);
}

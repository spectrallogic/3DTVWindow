export type AppMode = "mirror" | "tv" | "phone";

export function resolveMode(loc: { pathname: string; search: string; hash: string }): AppMode {
  const query = new URLSearchParams(loc.search).get("mode");
  if (query === "mirror" || query === "tv" || query === "phone") return query;
  const hash = loc.hash.replace(/^#/, "").split("&")[0]?.split("?")[0] ?? "";
  if (hash === "mirror" || hash === "tv" || hash === "phone") return hash;
  const path = loc.pathname.replace(/\/+$/, "") || "/";
  if (path === "/tv" || path.endsWith("/tv")) return "tv";
  if (path === "/phone" || path.endsWith("/phone")) return "phone";
  return "mirror";
}

/** Absolute URL for a mode on the current page. Query mode works without server rewrites. */
export function modeUrl(mode: AppMode, href = window.location.href): string {
  const url = new URL(href);
  url.searchParams.set("mode", mode);
  url.hash = "";
  return url.toString();
}

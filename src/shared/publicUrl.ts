/** Resolve a file in `public/` for both the dev server and a relative GitHub Pages build. */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const clean = path.replace(/^\//, "");
  const joined = base.endsWith("/") ? `${base}${clean}` : `${base}/${clean}`;
  if (typeof window === "undefined") return joined;
  return new URL(joined, window.location.href).href;
}

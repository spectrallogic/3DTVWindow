import { describe, expect, it } from "vitest";
import { resolveMode } from "../src/shared/routes";

describe("app mode routing", () => {
  it("defaults to mirror mode for the site root and a Pages subpath", () => {
    expect(resolveMode({ pathname: "/", search: "", hash: "" })).toBe("mirror");
    expect(resolveMode({ pathname: "/3DTVWindow/", search: "", hash: "" })).toBe("mirror");
    expect(resolveMode({ pathname: "/3DTVWindow/index.html", search: "", hash: "" })).toBe("mirror");
  });

  it("honors query and hash modes before the path", () => {
    expect(resolveMode({ pathname: "/tv", search: "?mode=phone", hash: "" })).toBe("phone");
    expect(resolveMode({ pathname: "/", search: "", hash: "#tv" })).toBe("tv");
    expect(resolveMode({ pathname: "/3DTVWindow/", search: "?mode=mirror", hash: "" })).toBe("mirror");
  });

  it("keeps /tv and /phone for the local server", () => {
    expect(resolveMode({ pathname: "/tv", search: "", hash: "" })).toBe("tv");
    expect(resolveMode({ pathname: "/phone/", search: "", hash: "" })).toBe("phone");
    expect(resolveMode({ pathname: "/3DTVWindow/tv", search: "", hash: "" })).toBe("tv");
  });
});

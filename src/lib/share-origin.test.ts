import { describe, expect, it } from "vitest";
import { LIVE_ORIGIN, shareOrigin } from "./share-origin";

describe("shareOrigin", () => {
  it("uses the main address when signed in on the longer team address", () => {
    expect(shareOrigin("https://swingscore-zhongxuankhwa-3963s-projects.vercel.app")).toBe(LIVE_ORIGIN);
  });

  it("uses the main address on a preview deployment address", () => {
    expect(shareOrigin("https://swingscore-git-some-branch-team.vercel.app")).toBe(LIVE_ORIGIN);
  });

  it("keeps the main address as it is", () => {
    expect(shareOrigin(LIVE_ORIGIN)).toBe(LIVE_ORIGIN);
  });

  it("keeps local and same-Wi-Fi addresses so testing still works", () => {
    expect(shareOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(shareOrigin("http://192.168.1.20:3000")).toBe("http://192.168.1.20:3000");
  });

  it("does not treat a look-alike host as vercel.app", () => {
    expect(shareOrigin("https://evilvercel.app")).toBe("https://evilvercel.app");
  });
});

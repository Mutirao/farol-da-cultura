import { afterEach, describe, expect, it, vi } from "vitest";
import { URL_GOOGLE_PLAY, urlAppStore } from "../src/agenda/paginas";

describe("links das lojas", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("o link do Google Play usa o bundle de produção", () => {
    expect(URL_GOOGLE_PLAY).toBe(
      "https://play.google.com/store/apps/details?id=br.com.farol.cultura",
    );
  });

  it("sem EXPO_PUBLIC_APP_STORE_URL não há link da App Store", () => {
    expect(urlAppStore(undefined)).toBeNull();
    expect(urlAppStore("")).toBeNull();
    expect(urlAppStore("http://x")).toBeNull();
    expect(urlAppStore("javascript:alert(1)")).toBeNull();
  });

  it("com EXPO_PUBLIC_APP_STORE_URL https o link entra", () => {
    expect(urlAppStore("https://apps.apple.com/br/app/id123")).toBe(
      "https://apps.apple.com/br/app/id123",
    );
    vi.stubEnv(
      "EXPO_PUBLIC_APP_STORE_URL",
      "https://apps.apple.com/br/app/id456",
    );
    expect(urlAppStore()).toBe("https://apps.apple.com/br/app/id456");
  });
});

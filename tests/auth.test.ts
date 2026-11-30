import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCookies } from "./helpers";

const fc = fakeCookies();
vi.mock("next/headers", () => ({ cookies: async () => fc.store }));

import { grantAccess, hasAccess, hashPassword, verifyPassword } from "@/lib/auth";

const sess = (id = "s1", passwordHash = "h1") => ({ id, passwordHash }) as any;

describe("senha", () => {
  it("hash não guarda a senha e verifica corretamente", async () => {
    const h = await hashPassword("segredo");
    expect(h).not.toContain("segredo");
    expect(await verifyPassword("segredo", h)).toBe(true);
    expect(await verifyPassword("errada", h)).toBe(false);
  });
  it("mesma senha gera hashes diferentes (salt)", async () => {
    expect(await hashPassword("x1234")).not.toBe(await hashPassword("x1234"));
  });
});

describe("cookie de acesso", () => {
  beforeEach(() => fc.jar.clear());
  it("sem cookie não tem acesso; com cookie tem", async () => {
    expect(await hasAccess(sess())).toBe(false);
    await grantAccess(sess());
    expect(await hasAccess(sess())).toBe(true);
  });
  it("cookie de uma sessão não vale para outra nem após trocar a senha", async () => {
    await grantAccess(sess("s1", "h1"));
    fc.jar.set("pp_s2", fc.jar.get("pp_s1")!);
    expect(await hasAccess(sess("s2", "h1"))).toBe(false);
    expect(await hasAccess(sess("s1", "outro-hash"))).toBe(false);
  });
  it("cookie adulterado é rejeitado", async () => {
    fc.jar.set("pp_s1", "abc");
    expect(await hasAccess(sess())).toBe(false);
  });
});

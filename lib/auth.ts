import { createHmac, randomBytes, scrypt, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { Session } from "./types";

export const COOKIE_DAYS = 30;

export function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return new Promise((res, rej) =>
    scrypt(pw, salt, 32, (e, k) => (e ? rej(e) : res(`${salt}:${k.toString("hex")}`))),
  );
}

export function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  return new Promise((res, rej) =>
    scrypt(pw, salt, 32, (e, k) => {
      if (e) return rej(e);
      const a = Buffer.from(hash, "hex");
      res(a.length === k.length && timingSafeEqual(a, k));
    }),
  );
}

const secret = () => process.env.APP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-secret";
const cookieName = (id: string) => `pp_${id}`;
const sign = (s: Session) => createHmac("sha256", secret()).update(`${s.id}:${s.passwordHash}`).digest("hex");

/** Grants access to this session in the browser (HttpOnly signed cookie). */
export async function grantAccess(s: Session) {
  (await cookies()).set(cookieName(s.id), sign(s), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: COOKIE_DAYS * 86400,
    path: "/",
  });
}

export async function hasAccess(s: Session): Promise<boolean> {
  const v = (await cookies()).get(cookieName(s.id))?.value;
  if (!v) return false;
  const a = Buffer.from(v);
  const b = Buffer.from(sign(s));
  return a.length === b.length && timingSafeEqual(a, b);
}

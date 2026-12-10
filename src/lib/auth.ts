import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

const SESSION_COOKIE_NAME = "erp_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

export interface AdminSession {
  adminId: number;
  username: string;
  exp: number;
}

function getSecret(): string {
  if (process.env.SCHOOL_ERP_SECRET) {
    return process.env.SCHOOL_ERP_SECRET;
  }
  if (process.env.SUPABASE_KEY) {
    return crypto
      .createHash("sha256")
      .update(`erp-session::${process.env.SUPABASE_KEY}`)
      .digest("hex");
  }
  return crypto
    .createHash("sha256")
    .update(`local-dev::${process.cwd()}`)
    .digest("hex");
}

/**
 * Hash a password in Werkzeug-compatible pbkdf2:sha256 format.
 */
export function hashPassword(password: string): string {
  const iterations = 600000;
  const salt = crypto.randomBytes(12).toString("base64url").slice(0, 16);
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  return `pbkdf2:sha256:${iterations}$${salt}$${derived.toString("hex")}`;
}

/**
 * Verify password against Werkzeug pbkdf2:sha256:<iters>$<salt>$<hex> hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [methodPart, salt, expectedHex] = parts;
  const methodTokens = methodPart.split(":");
  if (methodTokens[0] !== "pbkdf2" || methodTokens[1] !== "sha256") {
    return false;
  }
  const iterations = Number(methodTokens[2] || "600000");
  if (!Number.isFinite(iterations) || iterations <= 0) return false;

  const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(adminId: number, username: string): string {
  const payload: AdminSession = {
    adminId,
    username,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AdminSession | null {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = signPayload(encoded);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AdminSession;
    if (!parsed.adminId || !parsed.username || parsed.exp < Date.now() / 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireAdminSession(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function setAdminSessionCookie(
  adminId: number,
  username: string
): Promise<void> {
  const store = await cookies();
  const reqHeaders = await headers();
  const forwardedProto = reqHeaders.get("x-forwarded-proto") || "";
  const origin = reqHeaders.get("origin") || "";
  const isHttps =
    forwardedProto.split(",")[0].trim() === "https" ||
    origin.startsWith("https://");

  const token = createSessionToken(adminId, username);
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

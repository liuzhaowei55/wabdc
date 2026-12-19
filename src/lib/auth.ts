import { betterAuth } from "better-auth";
import { asc } from "drizzle-orm";
import { user as userTable } from "../db/schema";
import { db, sqlite } from "./server-db";

const baseOrigin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const extraOrigins = (process.env.TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
// 免配置：本机与私有局域网（手机同一 WiFi 访问）默认可信
const lanOrigins = [
  "http://localhost:*",
  "http://127.0.0.1:*",
  "http://10.*.*.*:*",
  "http://192.168.*.*:*",
  ...Array.from({ length: 16 }, (_, i) => `http://172.${16 + i}.*.*:*`),
];

export const auth = betterAuth({
  database: sqlite,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: baseOrigin,
  trustedOrigins: [baseOrigin, "http://localhost:3000", ...lanOrigins, ...extraOrigins],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 天
    updateAge: 60 * 60 * 24,
  },
});

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export async function getSessionUser(req: Request): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: req.headers });
  return (session?.user as SessionUser | undefined) ?? null;
}

/** 管理员：配置 ADMIN_EMAIL 时仅该邮箱；未配置时回退为首个注册用户 */
export function isAdmin(user: SessionUser): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) return user.email.toLowerCase() === adminEmail;
  const first = db
    .select({ id: userTable.id })
    .from(userTable)
    .orderBy(asc(userTable.createdAt))
    .limit(1)
    .get();
  return first?.id === user.id;
}

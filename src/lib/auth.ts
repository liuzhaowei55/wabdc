import { betterAuth } from "better-auth";
import { sqlite } from "./server-db";

export const auth = betterAuth({
  database: sqlite,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  trustedOrigins: [process.env.BETTER_AUTH_URL ?? "http://localhost:3000"],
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

/** 管理员：.env 指定邮箱，或首个注册用户 */
export function isAdmin(user: SessionUser): boolean {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail && user.email.toLowerCase() === adminEmail) return true;
  const first = sqlite.prepare("SELECT id FROM user ORDER BY createdAt ASC LIMIT 1").get() as
    | { id: string }
    | undefined;
  return first?.id === user.id;
}

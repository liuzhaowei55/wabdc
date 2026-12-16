// 生成 better-auth 数据表（user/session/account/verification）
// 运行: pnpm db:migrate
import { getMigrations } from "better-auth/db/migration";
import { auth } from "../src/lib/auth";

const { runMigrations } = await getMigrations(auth.options);
await runMigrations();
console.log("auth tables migrated → data/app.db");

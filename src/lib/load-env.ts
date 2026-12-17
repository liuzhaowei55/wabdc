import fs from "node:fs";
import path from "node:path";

/** 本地 next dev/build/start 时加载 data/.env；已存在的环境变量优先，不覆盖 */
export function loadEnv(): void {
  const envFile = path.join(process.cwd(), "data", ".env");
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
}

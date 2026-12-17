import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/app-schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: "./data/app.db",
  },
});

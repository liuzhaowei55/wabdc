import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

// better-auth 表（由 better-auth 原生 SQLite 适配器读写；日期列实际存 ISO 字符串）
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("emailVerified", { mode: "boolean" }).notNull(),
  image: text("image"),
  createdAt: text("createdAt").notNull(),
  updatedAt: text("updatedAt").notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: text("expiresAt").notNull(),
    token: text("token").notNull().unique(),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_userId_idx").on(t.userId)]
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: text("accessTokenExpiresAt"),
    refreshTokenExpiresAt: text("refreshTokenExpiresAt"),
    scope: text("scope"),
    password: text("password"),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
  },
  (t) => [index("account_userId_idx").on(t.userId)]
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: text("expiresAt").notNull(),
    createdAt: text("createdAt").notNull(),
    updatedAt: text("updatedAt").notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

// 业务表（local-first 同步中继）
export const reviews = sqliteTable(
  "reviews",
  {
    userId: text("userId").notNull(),
    word: text("word").notNull(),
    ease: real("ease").notNull(),
    interval: integer("interval").notNull(),
    due: integer("due").notNull(),
    reps: integer("reps").notNull(),
    lapses: integer("lapses").notNull(),
    last: integer("last").notNull(),
    device: text("device").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.userId, t.word] }), index("idx_reviews_due").on(t.userId, t.due)]
);

export const reviewEvents = sqliteTable(
  "review_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("userId").notNull(),
    clientId: text("clientId").notNull(),
    word: text("word").notNull(),
    quality: integer("quality").notNull(),
    mode: text("mode").notNull(),
    isNew: integer("isNew", { mode: "boolean" }).notNull(),
    ts: integer("ts").notNull(),
  },
  (t) => [unique().on(t.userId, t.clientId), index("idx_events_user_ts").on(t.userId, t.ts)]
);

export const dailyStats = sqliteTable(
  "daily_stats",
  {
    userId: text("userId").notNull(),
    date: text("date").notNull(),
    deviceId: text("deviceId").notNull(),
    reviewed: integer("reviewed").notNull(),
    learned: integer("learned").notNull(),
    updatedAt: integer("updatedAt").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date, t.deviceId] })]
);

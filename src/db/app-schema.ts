import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

// 业务表（local-first 同步中继）；由 drizzle-kit 生成迁移、Drizzle migrator 执行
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

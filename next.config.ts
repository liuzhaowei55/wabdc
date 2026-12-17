import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker 镜像使用官方推荐的 standalone 输出（只打包运行时必需文件）
  output: "standalone",
  // pnpm 符号链接布局下确保原生模块 better-sqlite3 被追踪进 standalone
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/better-sqlite3/**",
      "./node_modules/bindings/**",
      "./node_modules/file-uri-to-path/**",
    ],
  },
  // 本地数据目录不进镜像（避免把开发库/备份打进 standalone）
  outputFileTracingExcludes: {
    "/*": ["./data/**", "./data-fetch.log"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["better-sqlite3"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

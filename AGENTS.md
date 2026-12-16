<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:project-release-rules -->

## 镜像发布规则（本项目）

- Docker 镜像只按 `package.json` 的 `version` 打 tag 推送，**不推送 `latest`**；远端仓库为 `registry.cn-hongkong.aliyuncs.com/liuzhaowei55/wabdc`。
- 每次需要推送镜像前，先检查 `package.json` 的 `version` 并提升版本号（语义化版本），再执行 `pnpm docker:push`；远端已存在同名 tag 时该脚本会拒绝推送。
- 线上升级只换镜像 tag，`data/` 卷保持不变，启动时自动迁移。

<!-- END:project-release-rules -->

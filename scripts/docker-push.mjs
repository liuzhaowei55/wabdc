// 构建并推送带版本号的镜像（只推 package.json 的 version，不推 latest）
// 规则：每次推送前提升 package.json 的 version；远端已存在同名版本 tag 时拒绝推送。
// 用法: pnpm docker:push
// 环境变量: IMAGE_REPO（默认阿里云 ACR 香港仓库）、IMAGE_PLATFORM（默认 linux/amd64，云服务器架构）
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const REGISTRY_REPO =
  process.env.IMAGE_REPO ?? "registry.cn-hongkong.aliyuncs.com/liuzhaowei55/wabdc";
const PLATFORM = process.env.IMAGE_PLATFORM ?? "linux/amd64";
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const version = String(pkg.version ?? "").trim();

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { stdio: "inherit", ...opts });
}

function output(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return { status: r.status, stdout: (r.stdout ?? "").trim() };
}

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail(`package.json version 不是合法语义化版本号: "${version}"`);
}

const dirty = output("git", ["status", "--porcelain"]).stdout;
if (dirty) {
  console.warn("⚠ 工作区有未提交改动，镜像将包含这些改动（建议先提交再推送）");
}

// 检查远端是否已存在该版本 tag：存在则必须先提升版本号
const remoteTag = `${REGISTRY_REPO}:${version}`;
const check = output("docker", ["manifest", "inspect", remoteTag]);
if (check.status === 0) {
  fail(`远端已存在 ${remoteTag}，请先提升 package.json 的 version 再推送`);
}

const localTag = `wabdc:${version}`;
console.log(`→ 构建 ${localTag}（版本 ${version}，平台 ${PLATFORM}）`);
if (run("docker", ["build", "--platform", PLATFORM, "-t", localTag, "."]).status !== 0) {
  fail("docker build 失败");
}
const builtArch = output("docker", [
  "image",
  "inspect",
  "--format",
  "{{.Os}}/{{.Architecture}}",
  localTag,
]).stdout;
if (builtArch && builtArch !== PLATFORM) {
  fail(`镜像架构是 ${builtArch}，与目标平台 ${PLATFORM} 不一致`);
}
if (builtArch) console.log(`  架构确认: ${builtArch}`);
if (run("docker", ["tag", localTag, remoteTag]).status !== 0) fail("docker tag 失败");
console.log(`→ 推送 ${remoteTag}`);
if (run("docker", ["push", remoteTag]).status !== 0) fail("docker push 失败");

const digest = output("docker", [
  "image",
  "inspect",
  "--format",
  "{{index .RepoDigests 0}}",
  remoteTag,
]).stdout;
console.log(`✓ 已推送 ${remoteTag}${digest ? `\n  ${digest}` : ""}`);

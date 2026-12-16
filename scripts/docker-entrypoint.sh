#!/bin/sh
# 容器入口：
# 1) 以 root 启动时先确保挂载的 /app/data 对 node 用户可写（兼容宿主机 bind mount），再降权重新执行本脚本
# 2) 以 node 身份运行数据库迁移（自动生成密钥/升级前快照/建表，幂等），成功后 exec 启动服务（PID 1 直接接收 SIGTERM）
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p /app/data/logs /app/data/backups
  chown -R node:node /app/data
  exec setpriv --reuid=node --regid=node --clear-groups env HOME=/home/node "$0" "$@"
fi

node --env-file-if-exists=/app/data/.env migrate.mjs
exec node --env-file-if-exists=/app/data/.env server.js
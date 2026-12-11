#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="${1:-/var/shrimp-farm}"
OUT_DIR="${BASE_DIR}/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
STAGE_DIR="$(mktemp -d)"
ARCHIVE_PATH="${OUT_DIR}/shrimp-v3-bundle-${STAMP}.tar.gz"

mkdir -p "${OUT_DIR}" "${STAGE_DIR}/data"

echo "[1/4] 安全热备 SQLite 数据库..."
for DB_NAME in shrimp_v3.sqlite database.sqlite; do
  if [ -f "${BASE_DIR}/data/${DB_NAME}" ]; then
    if command -v sqlite3 >/dev/null 2>&1; then
      sqlite3 "${BASE_DIR}/data/${DB_NAME}" ".backup '${STAGE_DIR}/data/${DB_NAME}'"
    elif docker ps --format '{{.Names}}' | grep -q '^shrimp-farm-v3$'; then
      docker exec shrimp-farm-v3 sqlite3 "/app/backend/data/${DB_NAME}" ".backup '/app/backend/data/.tmp_${DB_NAME}'"
      mv "${BASE_DIR}/data/.tmp_${DB_NAME}" "${STAGE_DIR}/data/${DB_NAME}"
    else
      cp "${BASE_DIR}/data/${DB_NAME}" "${STAGE_DIR}/data/${DB_NAME}"
    fi
  fi
done

echo "[2/4] 复制现场照片 uploads 与热更包 ota..."
for SUB in uploads ota; do
  if [ -d "${BASE_DIR}/data/${SUB}" ]; then
    cp -a "${BASE_DIR}/data/${SUB}" "${STAGE_DIR}/data/${SUB}"
  fi
done

# 兼容迁移：若旧 v1 容器内仍有未移出的 /app/backend/public/uploads，一并导出
if docker ps --format '{{.Names}}' | grep -q '^shrimp-farm-system$'; then
  if docker exec shrimp-farm-system test -d /app/backend/public/uploads; then
    mkdir -p "${STAGE_DIR}/data/uploads"
    docker cp shrimp-farm-system:/app/backend/public/uploads/. "${STAGE_DIR}/data/uploads/" || true
  fi
fi

echo "[3/4] 复制环境配置 .env 与 docker-compose.yml..."
for F in .env docker-compose.yml; do
  if [ -f "${BASE_DIR}/src/${F}" ]; then
    cp "${BASE_DIR}/src/${F}" "${STAGE_DIR}/${F}"
  elif [ -f "${BASE_DIR}/${F}" ]; then
    cp "${BASE_DIR}/${F}" "${STAGE_DIR}/${F}"
  fi
done

echo "[4/4] 生成迁移压缩包: ${ARCHIVE_PATH}"
tar -czf "${ARCHIVE_PATH}" -C "${STAGE_DIR}" .
rm -rf "${STAGE_DIR}"
echo "完成！可将 ${ARCHIVE_PATH} 拷贝至新服务器执行 import_bundle.sh 还原。"

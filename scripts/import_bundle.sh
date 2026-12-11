#!/usr/bin/env bash
set -euo pipefail

BUNDLE_FILE="${1:-}"
SRC_DIR="${2:-/var/shrimp-farm/src}"
BASE_DIR="/var/shrimp-farm"

if [ -z "${BUNDLE_FILE}" ] || [ ! -f "${BUNDLE_FILE}" ]; then
  echo "用法: $0 <shrimp-v3-bundle.tar.gz> [源码目录，默认 /var/shrimp-farm/src]"
  exit 1
fi

TMP_DIR="$(mktemp -d)"
tar -xzf "${BUNDLE_FILE}" -C "${TMP_DIR}"

mkdir -p "${BASE_DIR}/data/uploads" "${BASE_DIR}/data/ota" "${SRC_DIR}"

for DB_NAME in shrimp_v3.sqlite database.sqlite; do
  if [ -f "${TMP_DIR}/data/${DB_NAME}" ]; then
    if [ -f "${BASE_DIR}/data/${DB_NAME}" ]; then
      cp "${BASE_DIR}/data/${DB_NAME}" "${BASE_DIR}/data/${DB_NAME}.bak.$(date +%s)"
    fi
    cp "${TMP_DIR}/data/${DB_NAME}" "${BASE_DIR}/data/${DB_NAME}"
  fi
done

for SUB in uploads ota; do
  if [ -d "${TMP_DIR}/data/${SUB}" ]; then
    cp -a "${TMP_DIR}/data/${SUB}/." "${BASE_DIR}/data/${SUB}/"
  fi
done

if [ -f "${TMP_DIR}/.env" ] && [ ! -f "${SRC_DIR}/.env" ]; then
  cp "${TMP_DIR}/.env" "${SRC_DIR}/.env"
fi

rm -rf "${TMP_DIR}"

cd "${SRC_DIR}"
docker compose up -d --build
echo "还原并启动完成！"

# 智慧虾塘 v3 · 换电脑接手、云服务器迁移与发版手册

本文件随代码库存储在私有仓库 `shrimp-farm-v3` 中，换新电脑或重装系统后，克隆本仓库即可立刻掌握全部服务器拓扑、旧数据迁移、OTA 热更新与 Android APK 发版方法。

---

## 1. 服务器基础设施档案

| 项目 | 值 |
| :--- | :--- |
| 云厂商 / 地域 | 阿里云轻量应用服务器 · 韩国（首尔） |
| 规格 | 2 vCPU / 2 GiB 内存 / 40 GiB 系统盘 / Docker 26.1.3 |
| 公网地址 | `https://43.108.59.112/v3/`（Nginx 443 代理 `127.0.0.1:5001`；v1 旧版并行保留于 `https://43.108.59.112/` `127.0.0.1:5000`） |
| 手机 APK 直链 | `https://43.108.59.112/v3/ota/shrimp-farm-v3.apk` |
| SSH 连接 | `ssh -i ~/.ssh/weather_deploy -p 22987 root@43.108.59.112`（私钥鉴权，请勿明文入库） |
| v3 部署目录 | `/var/shrimp-farm/v3/`（保留 `/var/shrimp-farm/src/` 供回滚） |
| 宿主机唯一数据目录 | `/var/shrimp-farm/data/` |
| v1 旧数据库文件 | `/var/shrimp-farm/data/database.sqlite`（只读源，导入时绝不破坏） |
| v3 新数据库文件 | `/var/shrimp-farm/data/shrimp_v3.sqlite` |
| 照片与热更包目录 | `/var/shrimp-farm/data/uploads/` 与 `/var/shrimp-farm/data/ota/` |

---

## 2. 首次上线与旧库无损导入（在云服务器上执行）

1. 先用热备脚本备份现有数据：
   ```bash
   bash scripts/export_bundle.sh /var/shrimp-farm
   ```
2. 停掉旧容器（数据在 `/var/shrimp-farm/data/` 不会丢失），准备 `.env`：
   ```bash
   cp .env.example .env
   # 编辑 .env，填好真实的 JWT_SECRET、REGISTRATION_KEY、DEPLOY_API_KEY
   ```
3. 启动 v3 容器并执行只读无损迁移（把旧库导入 `shrimp_v3.sqlite`）：
   ```bash
   docker compose up -d --build
   docker exec shrimp-farm-v3 node /app/scripts/migrate_v1_to_v3.js \
     /app/backend/data/database.sqlite \
     /app/backend/data/shrimp_v3.sqlite
   ```
   > 迁移脚本以 `OPEN_READONLY` 打开旧库，原账号、密码哈希、30 口池塘、成本、营收、投料、用药、往年记录及历史水质归档全部保留，老账号直接登录即可使用！

---

## 3. GitHub Actions Secrets 清单（配置一次，永久自动发版）

在 GitHub 私有仓库 `pigfarmerjc/shrimp-farm-v3` -> `Settings` -> `Secrets and variables` -> `Actions` 中添加：

- **OTA 线上热更新 Secrets**：
  - `DEPLOY_URL`：`https://43.108.59.112/v3`（如果以后换服务器，只需改这里）
  - `DEPLOY_API_KEY`：与服务器 `.env` 中 `DEPLOY_API_KEY` 一致
- **可选 SSH 运维 Secrets**：
  - `DEPLOY_HOST` (`43.108.59.112`)、`DEPLOY_PORT` (`22987`)、`DEPLOY_USER` (`root`)、`DEPLOY_SSH_KEY`
- **可选 Android 正式签名 Secrets**（未配置时自动编译 Debug APK）：
  - `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASS`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASS`

---

## 4. 日常发版与线上热更新（OTA）

- **改界面 / 修 Bug / 加功能（95% 的更新）**：直接 `git push` 前端代码到 `main` 分支 → GitHub Actions 自动构建约 `400KB` 的前端热更包并通过 `/api/app/ota/publish` 推送到云服务器 → 手机端下次打开自动静默升级，无需重装 APK。
- **改原生权限 / 插件（极少数情况）**：在 GitHub Actions 手动触发 `Build Android APK (v3)` 工作流，下载生成的新版 `.apk` 上传到服务器 `/var/shrimp-farm/data/ota/` 或直接分发安装。

---

## 5. 以后更换新服务器（3 步搬家）

1. 在旧服务器打包全部数据：
   ```bash
   bash scripts/export_bundle.sh /var/shrimp-farm
   ```
2. 将 `/var/shrimp-farm/backups/shrimp-v3-bundle-*.tar.gz` 拷贝到新服务器。
3. 在新服务器运行还原脚本拉起服务：
   ```bash
   bash scripts/import_bundle.sh /path/to/shrimp-v3-bundle-xxxx.tar.gz /var/shrimp-farm/src
   ```
4. 手机 App 切服方式（无需重装）：
   - 方法 A：若使用了 GitHub 引导路由 JSON，更新其中 `primary` 地址，App 自动无感切换；
   - 方法 B：在 App「我的 → 服务器设置」扫码或粘贴新服务器地址 `shrimp-server://...` 一键切换。

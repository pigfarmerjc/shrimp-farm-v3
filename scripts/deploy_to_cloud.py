#!/usr/bin/env python3
"""
Reusable SSH/SFTP deployment script for shrimp-v3 (no hardcoded secrets).

Usage:
  python scripts/deploy_to_cloud.py [--apk releases/shrimp-farm-v3.0.0.apk] [--skip-build]
"""
import argparse
import os
import posixpath
import sys
import paramiko

DEFAULT_HOST = os.environ.get("SHRIMP_DEPLOY_HOST", "43.108.59.112")
DEFAULT_PORT = int(os.environ.get("SHRIMP_DEPLOY_PORT", "22987"))
DEFAULT_USER = os.environ.get("SHRIMP_DEPLOY_USER", "root")
DEFAULT_KEY = os.environ.get("SHRIMP_DEPLOY_KEY_FILE", os.path.expanduser("~/.ssh/weather_deploy"))
REMOTE_V3_DIR = "/var/shrimp-farm/v3"
REMOTE_OTA_DIR = "/var/shrimp-farm/data/ota"


def ensure_remote_dir(sftp, remote_dir):
    parts = []
    cur = remote_dir
    while cur and cur != "/":
        parts.append(cur)
        cur = posixpath.dirname(cur)
    for d in reversed(parts):
        try:
            sftp.stat(d)
        except IOError:
            sftp.mkdir(d)


def upload_tree(sftp, local_dir, remote_dir, exclude_dirs=None, exclude_files=None):
    exclude_dirs = set(exclude_dirs or [])
    exclude_files = set(exclude_files or [])
    ensure_remote_dir(sftp, remote_dir)
    for item in os.listdir(local_dir):
        if item in exclude_files:
            continue
        l_path = os.path.join(local_dir, item)
        r_path = posixpath.join(remote_dir, item)
        if os.path.isdir(l_path):
            if item in exclude_dirs:
                continue
            upload_tree(sftp, l_path, r_path, exclude_dirs, exclude_files)
        else:
            sftp.put(l_path, r_path)


def exec_checked(ssh, cmd):
    print(f"+ {cmd}")
    _, stdout, stderr = ssh.exec_command(cmd)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if out:
        print(out.rstrip())
    if err:
        print(err.rstrip(), file=sys.stderr)
    if code != 0:
        raise RuntimeError(f"Remote command failed ({code}): {cmd}")
    return out


def main():
    parser = argparse.ArgumentParser(description="Deploy shrimp-v3 to cloud server")
    parser.add_argument("--apk", help="Optional path to APK to upload as /ota/shrimp-farm-v3.apk")
    parser.add_argument("--skip-build", action="store_true", help="Upload only, skip docker compose build/up")
    args = parser.parse_args()

    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    key_file = DEFAULT_KEY if os.path.exists(DEFAULT_KEY) else None
    password = os.environ.get("SHRIMP_DEPLOY_PASSWORD")
    if not key_file and not password:
        print("Missing credentials: set SHRIMP_DEPLOY_KEY_FILE or SHRIMP_DEPLOY_PASSWORD.", file=sys.stderr)
        sys.exit(1)

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(
        DEFAULT_HOST,
        port=DEFAULT_PORT,
        username=DEFAULT_USER,
        key_filename=key_file,
        password=password,
        timeout=15,
    )

    try:
        sftp = ssh.open_sftp()
        ensure_remote_dir(sftp, REMOTE_V3_DIR)
        for fname in ["Dockerfile", "docker-compose.yml", ".env.example"]:
            src = os.path.join(repo_root, fname)
            if os.path.exists(src):
                sftp.put(src, posixpath.join(REMOTE_V3_DIR, fname))

        upload_tree(
            sftp,
            os.path.join(repo_root, "scripts"),
            posixpath.join(REMOTE_V3_DIR, "scripts"),
        )
        upload_tree(
            sftp,
            os.path.join(repo_root, "backend"),
            posixpath.join(REMOTE_V3_DIR, "backend"),
            exclude_dirs={"node_modules", "data", "public"},
            exclude_files={".env"},
        )
        upload_tree(
            sftp,
            os.path.join(repo_root, "frontend"),
            posixpath.join(REMOTE_V3_DIR, "frontend"),
            exclude_dirs={"node_modules", "dist", "android"},
            exclude_files={".env"},
        )

        if args.apk:
            ensure_remote_dir(sftp, REMOTE_OTA_DIR)
            sftp.put(args.apk, posixpath.join(REMOTE_OTA_DIR, "shrimp-farm-v3.apk"))
            print(f"Uploaded APK to {REMOTE_OTA_DIR}/shrimp-farm-v3.apk")

        sftp.close()

        if not args.skip_build:
            exec_checked(ssh, f"cd {REMOTE_V3_DIR} && docker compose up -d --build")
            exec_checked(ssh, "docker ps --filter name=shrimp-farm-v3")
    finally:
        ssh.close()


if __name__ == "__main__":
    main()

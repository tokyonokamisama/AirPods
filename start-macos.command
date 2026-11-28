#!/bin/bash
# SoundArchive launcher for macOS. Double-click in Finder.
# (First time: right-click → 打开, because downloaded scripts are quarantined by Gatekeeper.)
cd "$(dirname "$0")" || exit 1
PORT=4173
LAN=""
[ "$1" = "lan" ] && LAN="--lan"
echo ""
echo "  SoundArchive · 声迹 · 私人聆听档案"
echo "  所有数据只在本机浏览器中处理，不会上传。"
echo ""
if [ ! -f dist/index.html ]; then
  if command -v node >/dev/null 2>&1; then
    echo "  首次运行：正在安装依赖并构建（只需一次）..."
    npm ci && npm run build:fast || { echo "  构建失败"; read -r -p "按回车退出"; exit 1; }
  else
    echo "  未找到 dist 目录，且没有安装 Node.js。请使用发布包 SoundArchive-offline.zip（已包含 dist）。"
    read -r -p "按回车退出"; exit 1
  fi
fi
open_url() { (sleep 1; open "http://localhost:$PORT/" 2>/dev/null || xdg-open "http://localhost:$PORT/" 2>/dev/null) & }
if command -v node >/dev/null 2>&1; then
  open_url
  exec node tools/serve.mjs dist "$PORT" $LAN
elif command -v python3 >/dev/null 2>&1; then
  echo "  未检测到 Node.js，使用 Python 启动本地服务（仅本机访问）。"
  open_url
  exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist
else
  echo "  需要 Node.js 或 Python 3。macOS 可通过「xcode-select --install」安装 Python 3，或从 nodejs.org 安装 Node.js。"
  read -r -p "按回车退出"; exit 1
fi

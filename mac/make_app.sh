#!/bin/zsh
# 가계부.app (mac/main.swift -> 맥 앱 한 개, 창 한 개) 를 money-book 폴더에 만든다. Dock 으로 끌어다 두면 된다.
# 연결 코드(server/Secret.js, git 에 없음)를 앱 안에 넣는다
set -e
cd "$(dirname "$0")/.."
APP="가계부.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O mac/main.swift -o "$APP/Contents/MacOS/money-book"
sed -n "s/.*CODE = '\([0-9]*\)'.*/\1/p" server/Secret.js > "$APP/Contents/Resources/sync-code.txt"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.kimdg0116.money-book</string>
  <key>CFBundleName</key><string>가계부</string>
  <key>CFBundleDisplayName</key><string>가계부</string>
  <key>CFBundleExecutable</key><string>money-book</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
# 아이콘: 폰 앱 아이콘(icon-1024.png)을 둥근 사각형 안에
/usr/bin/python3 - <<'PY'
from PIL import Image, ImageDraw
n = 1024; src = Image.open('icon-1024.png').convert('RGBA').resize((n - 180, n - 180))
m = Image.new('L', src.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0) + src.size, radius=190, fill=255)
im = Image.new('RGBA', (n, n), (0, 0, 0, 0)); im.paste(src, (90, 90), m); im.save('/tmp/money-book-icon.png')
PY
rm -rf /tmp/mb.iconset && mkdir /tmp/mb.iconset
for s in 16 32 128 256 512; do
  sips -z $s $s /tmp/money-book-icon.png --out /tmp/mb.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) /tmp/money-book-icon.png --out /tmp/mb.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns /tmp/mb.iconset -o "$APP/Contents/Resources/AppIcon.icns"
# 고정 서명(키체인 「Dongkyu Local Apps」)이 있으면 그것으로, 없으면 임시 서명
if security find-identity -p codesigning 2>/dev/null | grep -q "Dongkyu Local Apps"; then codesign --force --deep -s "Dongkyu Local Apps" "$APP"; else codesign --force --deep -s - "$APP"; fi
touch "$APP"
echo "만듦: $PWD/$APP"

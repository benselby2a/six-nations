#!/bin/bash
# Makes the iPhone launch screens (icons/splash-WxH.png): the app's green with the icon in the middle.
# Needs ImageMagick (convert). Run from the repo root, then dev/build.sh. The <link> tags in index.html list the same sizes.
set -e
cd "$(dirname "$0")/.."
for size in 1170x2532 1179x2556 1284x2778 1290x2796 1206x2622 1320x2868 1125x2436 1242x2688 828x1792 750x1334; do
  w=${size%x*}; h=${size#*x}; icon=$((w * 30 / 100))
  convert -size ${w}x${h} xc:'#00694b' \( icons/icon-512.png -resize ${icon}x${icon} \) -gravity center -composite -strip -colors 64 PNG8:icons/splash-$size.png
done
ls -la icons/splash-*.png

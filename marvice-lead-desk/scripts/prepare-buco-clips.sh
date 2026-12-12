#!/usr/bin/env bash
# Cuts the short silent loops used on /demo/buco from BuCo.'s two public reels.
# Only shots of food, hands and the room are used; no shot shows a face.
# Usage: scripts/prepare-buco-clips.sh <conservatory-reel.mp4> <8am-reel.mp4>   (needs ffmpeg)
set -euo pipefail
A="$1"; B="$2"
OUT="$(dirname "$0")/../public/demo/buco/film"
mkdir -p "$OUT"

# The conservatory reel carries burned-in captions low in the frame, so it is cropped from the top.
CROP_A="crop=720:800:0:0"
CROP_B="crop=720:800:0:240"
CROP_B_TOP="crop=720:800:0:0"
SIZE="540:600"
ENC=(-an -c:v libx264 -preset slow -crf 29 -pix_fmt yuv420p -r 24 -movflags +faststart)

# cut <name> <source> <crop> <start:end> [<start:end> ...]
cut() {
  local name="$1" src="$2" crop="$3"; shift 3
  local parts="" n=0
  for range in "$@"; do
    parts+="[0:v]trim=${range%%:*}:${range##*:},setpts=PTS-STARTPTS,${crop},scale=${SIZE}[v$n];"
    n=$((n + 1))
  done
  local inputs=""; for i in $(seq 0 $((n - 1))); do inputs+="[v$i]"; done
  ffmpeg -v error -y -i "$src" -filter_complex "${parts}${inputs}concat=n=${n}:v=1[out]" -map "[out]" "${ENC[@]}" "$OUT/$name.mp4"
  ffmpeg -v error -y -i "$OUT/$name.mp4" -frames:v 1 -q:v 4 "$OUT/$name.jpg"
}

# Hero: three loops from the 8 AM reel (shot at BuCo. Bengaluru).
cut hero-wall  "$B" "$CROP_B_TOP" 0.05:1.9
cut hero-plate "$B" "$CROP_B" 23.5:25.9 27.05:27.9
cut hero-toast "$B" "$CROP_B" 8.05:8.9 40.05:40.9 24.05:24.9

# The kitchen film, in the order the buns are built.
cut film-1 "$A" "$CROP_A" 25.0:26.5
cut film-2 "$A" "$CROP_A" 46.4:48.8
cut film-3 "$A" "$CROP_A" 50.45:52.9
cut film-4 "$A" "$CROP_A" 53.05:55.8
cut film-5 "$A" "$CROP_A" 33.05:35.6
cut film-6 "$A" "$CROP_A" 56.05:57.8

# The space backdrop on phones: full-height cuts of the wall, a table and two plates.
SIZE="720:1280"
cut space "$B" "crop=720:1280:0:0" 0.05:1.9 33.05:34.3 8.05:8.9 27.05:28.2

ls -la "$OUT"

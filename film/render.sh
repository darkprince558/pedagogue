#!/bin/sh
# Renders both cuts, silent, into the app's public folder. Needs ffmpeg and Chrome.
set -e
export DO_NOT_TRACK=1 HYPERFRAMES_NO_TELEMETRY=1
npm run build
mkdir -p ../public/film renders
npx hyperframes render out/wide -o renders/wide.mp4 -f 30
npx hyperframes render out/tall -o renders/tall.mp4 -f 30
for f in wide:pedagogue tall:pedagogue-vertical; do
  ffmpeg -y -loglevel error -i "renders/${f%%:*}.mp4" -an -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -movflags +faststart "../public/film/${f##*:}.mp4"
done
ffmpeg -y -loglevel error -ss 7.6 -i renders/wide.mp4 -frames:v 1 -q:v 3 ../public/film/poster.jpg

#!/usr/bin/env bash
# Usage: ref.sh STEAM_APPID OUTDIR [NFRAMES]  -> downloads official 1080p screenshots + extracts frames from the first trailer
set -e; app=$1; out=$2; n=${3:-12}; mkdir -p "$out"
curl -s --max-time 30 "https://store.steampowered.com/api/appdetails?appids=$app" > "$out/meta.json"
python3 - "$app" "$out" <<'PY'
import json,sys,urllib.request
app,out=sys.argv[1],sys.argv[2]; d=json.load(open(f"{out}/meta.json"))[app]['data']
print(d['name'])
for i,s in enumerate(d.get('screenshots',[])[:10]):
    urllib.request.urlretrieve(s['path_full'], f"{out}/ss_{i:02d}.jpg")
m=d.get('movies',[]); open(f"{out}/trailer.txt","w").write(m[0].get('hls_h264') or m[0].get('mp4',{}).get('max','') if m else '')
PY
t=$(cat "$out/trailer.txt"); if [ -n "$t" ]; then
  ffmpeg -loglevel error -y -t 90 -i "$t" -vf "fps=1/6,scale=1280:-2" -frames:v "$n" "$out/trailer_%02d.jpg" || echo "trailer extract failed"; fi
ls "$out" | grep -c jpg

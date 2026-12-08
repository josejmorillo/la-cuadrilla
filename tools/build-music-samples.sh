#!/usr/bin/env bash
# Genera assets/music/ (sonidos de la ronda "La Orquesta"). Necesita curl y ffmpeg.
# Fuentes y licencias en assets/music/CREDITS.md. Uso: bash tools/build-music-samples.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=assets/music; RAW=$(mktemp -d); mkdir -p "$OUT/song"
VSCO=https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master
SF=https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM

# Normaliza a -1 dB de pico, quita el silencio inicial (el golpe suena en el instante 0: latencia cero),
# recorta a DUR segundos con fundido final y pasa a mp3 mono.
prep() { # src dst dur
  local peak gain
  peak=$(ffmpeg -hide_banner -i "$1" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \([-0-9.]*\) dB.*/\1/p')
  gain=$(awk -v p="$peak" 'BEGIN{print -1 - p}')
  ffmpeg -hide_banner -loglevel error -y -i "$1" -ac 1 -ar 44100 \
    -af "volume=${gain}dB,silenceremove=start_periods=1:start_threshold=-36dB,atrim=0:$3,afade=t=out:st=$(awk -v d="$3" 'BEGIN{print d*0.6}'):d=$(awk -v d="$3" 'BEGIN{print d*0.4}')" \
    -b:a 96k "$2"
}
perc() { curl -sfL "$VSCO/$1" -o "$RAW/p.wav"; prep "$RAW/p.wav" "$OUT/$2.mp3" "$3"; }

perc "Percussion/Tumba-HitN_v2_rr1_Sum.wav"             zambomba    0.6   # tumba grave (ataque) + capa sintetizada "rrrum" en el código
perc "Percussion/Tamb1-Hit_v2_rr1_Sum.wav"              pandereta   0.5
perc "VSCO%201%20Percussion/varWood/guiro_short.wav"    botella     0.35  # güiro ≈ cuchara en botella de anís
perc "Percussion/Triangle6-Hit_v1_rr1_Sum.wav"          triangulo   1.6
perc "VSCO%201%20Percussion/varWood/wood_click_pp_3.wav" castanuelas 0.12
perc "Percussion/Sleighbells_Hit_v1_rr1_Mid.wav"        cascabeles  1.0

# Canción: una muestra por nota MIDI usada (melodía = celesta, bajo = contrabajo pizzicato, acordes = pizzicato).
NAMES=(C Db D Eb E F Gb G Ab A Bb B)
note() { echo "${NAMES[$(( $1 % 12 ))]}$(( $1 / 12 - 1 ))"; }
song() { # instrumento prefijo dur notas...
  local inst=$1 pre=$2 dur=$3; shift 3
  for m in "$@"; do curl -sfL "$SF/$inst-mp3/$(note "$m").mp3" -o "$RAW/s.mp3"; prep "$RAW/s.mp3" "$OUT/song/$pre$m.mp3" "$dur"; done
}
song celesta           mel 1.6 62 66 67 69 71 72 74 76 78 79
song acoustic_bass     bas 1.2 36 38 43
song pizzicato_strings chd 0.6 55 57 59 60 62 64 66 67
rm -rf "$RAW"
du -ch "$OUT"/*.mp3 "$OUT"/song/*.mp3 | tail -1

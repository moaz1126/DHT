#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=".pdf-build"
CSS="$OUT/print.css"

# ---------- English PDF ----------
pandoc APP_PRESENTATION.md \
  -o "$OUT/APP_PRESENTATION_EN.pdf" \
  --pdf-engine=xelatex \
  -V geometry:margin=0.8in \
  -V fontsize=10pt \
  -V colorlinks=true \
  -V linkcolor=blue \
  -V mainfont="Helvetica" \
  -V monofont="Menlo" \
  --syntax-highlighting=tango \
  --toc --toc-depth=2

echo "EN PDF done"

# ---------- Arabic PDF ----------
pandoc APP_PRESENTATION_AR.md \
  -o "$OUT/APP_PRESENTATION_AR.pdf" \
  --pdf-engine=xelatex \
  -V geometry:margin=0.8in \
  -V fontsize=11pt \
  -V colorlinks=true \
  -V linkcolor=blue \
  -V dir=rtl \
  -V bidi=bidi \
  -V mainfont="Geeza Pro" \
  -V monofont="Menlo" \
  -V CJKmainfont="Geeza Pro" \
  --syntax-highlighting=tango \
  --toc --toc-depth=2

echo "AR PDF done"
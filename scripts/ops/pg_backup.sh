#!/usr/bin/env bash
# Daily logical backup of the medinfo DB (T0 备份底座).
# Custom-format dump for pg_restore; 7 daily copies in /home/medinfo/backups; log per run.
# RPO ≤ 24h. Off-machine copies are pulled from this directory (see roadmap T0).
set -euo pipefail
umask 077
dest=/home/medinfo/backups
mkdir -p "$dest"
out="$dest/medinfo_$(date +%F).dump"
sudo -u postgres pg_dump -Fc medinfo > "$out"
find "$dest" -name 'medinfo_*.dump' -mtime +7 -delete
echo "$(date '+%F %T') dumped ${out} $(stat -c%s "$out") bytes" >> "$dest/backup.log"

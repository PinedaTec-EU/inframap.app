#!/usr/bin/env bash
# Sourced by the local launchers. Store only a password verifier outside Git.
umask 077
export PORTAL_SUPERADMIN_USERNAME="${PORTAL_SUPERADMIN_USERNAME:-superadmin}"
export PORTAL_PASSWORD_HASH_FILE="${PORTAL_PASSWORD_HASH_FILE:-$HOME/.config/inframap.app/password-hash}"
if [[ ! -f "$PORTAL_PASSWORD_HASH_FILE" ]]; then
  mkdir -p "$(dirname "$PORTAL_PASSWORD_HASH_FILE")"
  read -rsp 'Nueva contraseña local de superadmin (mínimo 15 caracteres): ' password
  echo
  read -rsp 'Repite la contraseña: ' confirmation
  echo
  [[ "$password" == "$confirmation" ]] || { echo 'Las contraseñas no coinciden.' >&2; exit 1; }
  hash="$(printf '%s' "$password" | node scripts/password-hash.mjs)"
  (set -C; printf '%s\n' "$hash" > "$PORTAL_PASSWORD_HASH_FILE")
  unset password confirmation hash
fi

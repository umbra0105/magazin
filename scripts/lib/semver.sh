#!/usr/bin/env bash
# Versiuni semantice în bash (Faza 19), fără dependențe: aceleași reguli ca packages/config/src/semver.ts (un test le compară
# pe un tabel de perechi). Se încarcă cu `source`. Cifrele se compară ca text de cifre (lungime, apoi lexicografic), deci
# nu depășesc limitele numerelor din bash.

set -euo pipefail
export LC_COLLATE=C

# semver_valid VERSIUNE: 0 dacă e `major.minor.patch[-pre][+build]` strict
semver_valid() {
  local v="$1" core pre="" build=""
  [ -n "$v" ] && [ "${#v}" -le 256 ] || return 1
  case "$v" in *[[:space:]]*) return 1 ;; esac
  if [[ "$v" == *+* ]]; then
    build="${v#*+}"
    v="${v%%+*}"
    [ -n "$build" ] || return 1
    local id
    local -a ids
    IFS='.' read -r -a ids <<<"$build"
    for id in "${ids[@]}"; do [[ "$id" =~ ^[0-9A-Za-z-]+$ ]] || return 1; done
  fi
  if [[ "$v" == *-* ]]; then
    pre="${v#*-}"
    core="${v%%-*}"
    [ -n "$pre" ] || return 1
    local pid
    local -a pids
    IFS='.' read -r -a pids <<<"$pre"
    for pid in "${pids[@]}"; do
      [[ "$pid" =~ ^[0-9A-Za-z-]+$ ]] || return 1
      # un identificator numeric nu are zerouri în față
      if [[ "$pid" =~ ^[0-9]+$ ]] && [[ ! "$pid" =~ ^(0|[1-9][0-9]*)$ ]]; then return 1; fi
    done
  else
    core="$v"
  fi
  [[ "$core" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
}

# _semver_num_cmp A B: compară două șiruri de cifre fără zerouri în față; rezultatul în variabila _NUM (fără subshell: rapid)
_semver_num_cmp() {
  if [ "${#1}" -lt "${#2}" ]; then _NUM=-1; return; fi
  if [ "${#1}" -gt "${#2}" ]; then _NUM=1; return; fi
  if [[ "$1" < "$2" ]]; then _NUM=-1; elif [[ "$1" > "$2" ]]; then _NUM=1; else _NUM=0; fi
}

# semver_cmp A B: scrie -1, 0 sau 1; întoarce 2 (și scrie eroare) la o versiune invalidă
semver_cmp() {
  semver_valid "$1" || { printf 'Versiune invalidă: %s\n' "${1:0:40}" >&2; return 2; }
  semver_valid "$2" || { printf 'Versiune invalidă: %s\n' "${2:0:40}" >&2; return 2; }
  local a="${1%%+*}" b="${2%%+*}" apre="" bpre=""
  [[ "$a" == *-* ]] && apre="${a#*-}" && a="${a%%-*}"
  [[ "$b" == *-* ]] && bpre="${b#*-}" && b="${b%%-*}"
  local -a ac bc
  IFS='.' read -r -a ac <<<"$a"
  IFS='.' read -r -a bc <<<"$b"
  local i
  for i in 0 1 2; do
    _semver_num_cmp "${ac[$i]}" "${bc[$i]}"
    if [ "$_NUM" != 0 ]; then echo "$_NUM"; return 0; fi
  done
  if [ -z "$apre" ] && [ -z "$bpre" ]; then echo 0; return 0; fi
  if [ -z "$apre" ]; then echo 1; return 0; fi
  if [ -z "$bpre" ]; then echo -1; return 0; fi
  local -a ap bp
  IFS='.' read -r -a ap <<<"$apre"
  IFS='.' read -r -a bp <<<"$bpre"
  local n="${#ap[@]}"
  [ "${#bp[@]}" -lt "$n" ] && n="${#bp[@]}"
  local x y
  for ((i = 0; i < n; i++)); do
    x="${ap[$i]}"
    y="${bp[$i]}"
    [ "$x" = "$y" ] && continue
    if [[ "$x" =~ ^[0-9]+$ ]] && [[ "$y" =~ ^[0-9]+$ ]]; then
      _semver_num_cmp "$x" "$y"
      echo "$_NUM"
      return 0
    fi
    if [[ "$x" =~ ^[0-9]+$ ]]; then echo -1; return 0; fi
    if [[ "$y" =~ ^[0-9]+$ ]]; then echo 1; return 0; fi
    if [[ "$x" < "$y" ]]; then echo -1; else echo 1; fi
    return 0
  done
  if [ "${#ap[@]}" -lt "${#bp[@]}" ]; then echo -1; elif [ "${#ap[@]}" -gt "${#bp[@]}" ]; then echo 1; else echo 0; fi
}

# semver_major V: prima cifră (pentru salturile de versiune majoră)
semver_major() { local v="${1%%+*}"; v="${v%%-*}"; echo "${v%%.*}"; }

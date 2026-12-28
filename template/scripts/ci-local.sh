#!/usr/bin/env bash
# Lokaler Spiegel von .github/workflows/security.yml — VOR dem Push ausführen,
# damit man die "workflow failed"-Benachrichtigung nicht erst nach dem Push sieht.
#
# Prüft dieselben Gates wie die CI:
#   1. npm audit  (Hard-Fail nur bei CRITICAL)         — nutzt Lockfile, schnell
#   2. License-Gate (scripts/check-licenses.mjs)       — Allowlist, liest das Lockfile
#   3. Trivy fs-Scan (CRITICAL, ignore-unfixed)        — nur wenn `trivy` installiert
#   4. Trivy config/secret (report-only, bricht nicht) — nur wenn `trivy` installiert
#   5. Abhängigkeits-Regeln (scripts/check-deps.mjs)   — Begründung, Alter, Wartung, Nutzung, Obergrenze
#
# Usage:  ci-local.sh [repo-verzeichnis]     (Default: aktuelles Verzeichnis)
# Exit 0 = alle blockierenden Gates grün, sonst 1.

set -uo pipefail
REPO="${1:-.}"
cd "$REPO" || { echo "Verzeichnis nicht gefunden: $REPO"; exit 2; }
echo "▶ CI-Local in: $(pwd)"

FAIL=0

for dir in backend frontend; do
  [ -f "$dir/package.json" ] || continue
  echo ""
  echo "── $dir ───────────────────────────────────────────────"

  # 1) npm audit (kein Install nötig)
  if ( cd "$dir" && npm audit --audit-level=critical >/tmp/cil-audit.txt 2>&1 ); then
    echo "  ✓ npm audit: keine CRITICAL"
  else
    echo "  ✗ npm audit: CRITICAL gefunden"; sed 's/^/      /' /tmp/cil-audit.txt | tail -8; FAIL=1
  fi
done

# 2) License-Gate: liest die Lockfiles, installiert nichts. Allowlist wie in der CI.
echo ""
echo "── License-Gate (check-licenses) ──────────────────────"
LICENSE_ALLOW="$(sed -n 's/^ *LICENSE_ALLOW: "\(.*\)"$/\1/p' .github/workflows/security.yml)"
export LICENSE_ALLOW
node scripts/check-licenses.mjs || FAIL=1

# 3+4) Trivy (optional — nur wenn installiert; sonst überspringen)
echo ""
if command -v trivy >/dev/null 2>&1; then
  echo "── trivy fs (CRITICAL, ignore-unfixed) ────────────────"
  if trivy fs --scanners vuln --severity CRITICAL --ignore-unfixed --exit-code 1 --quiet . ; then
    echo "  ✓ trivy fs: keine CRITICAL"
  else
    echo "  ✗ trivy fs: CRITICAL gefunden"; FAIL=1
  fi
  echo "── trivy config/secret (report-only) ──────────────────"
  trivy fs --scanners misconfig,secret --severity HIGH,CRITICAL --exit-code 0 --quiet . || true
else
  echo "(trivy nicht installiert → fs-/config-Scan übersprungen. Install: brew install trivy)"
fi

# 5) Abhängigkeits-Regeln: Begründung neuer Pakete, Mindestalter neuer Versionen
# (gegen origin/main), Wartung. GitHub-Token aus `gh`, falls angemeldet (Archiv-Prüfung).
echo ""
echo "── Abhängigkeits-Regeln (check-deps) ──────────────────"
if [ -f scripts/check-deps.mjs ]; then
  if ! GH_TOKEN="${GH_TOKEN:-$(gh auth token 2>/dev/null || true)}" node scripts/check-deps.mjs; then FAIL=1; fi
else
  echo "(scripts/check-deps.mjs fehlt → übersprungen)"
fi

echo ""
if [ "$FAIL" -eq 0 ]; then
  echo "✅ Alle blockierenden CI-Gates lokal GRÜN — Push sollte durchlaufen."
else
  echo "❌ Mindestens ein Gate ROT — vor dem Push fixen (sonst kommt die failed-Benachrichtigung)."
fi
exit "$FAIL"

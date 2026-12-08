# AGENTS.md

Die Regeln für diese App stehen in [`CLAUDE.md`](./CLAUDE.md). Sie gelten für jeden
Coding-Agenten (Codex, Cursor, Claude Code) gleich. Lies sie vollständig, bevor du Code
änderst, besonders „Abhängigkeiten: selbst schreiben ist der Normalfall“: kein
`npm install` ohne Abwägung und Begründung, keine Pakete jünger als 90 Tage oder
Versionen jünger als 7 Tage, keine ungewarteten Pakete. `node scripts/check-deps.mjs`
prüft das.

`APPINFO.md` (und `APPINFO.<sprache>.md`) im Repo-Root ist die Bedienungsanleitung für die
Anwender und erscheint im Hilfe-Dialog von efa one. Halte sie bei jeder sichtbaren
Änderung aktuell, genau wie die README (Details: `CLAUDE.md` → „Anleitung der App“).

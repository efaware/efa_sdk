/**
 * Startet ein CommonJS-Backend direkt aus TypeScript, Ersatz für ts-node, tsconfig-paths und tsx:
 *
 *   node --watch -r ./scripts/ts-register.cjs src/index.ts
 *
 * Übersetzt wird mit dem vorhandenen `typescript`, Datei für Datei und ohne Typprüfung (die
 * macht `tsc`). Nodes eingebautes Type-Stripping allein reicht unseren Quellen nicht: Es löst
 * Importe ohne Endung nicht auf, lässt `import { Request } from 'express'` als Laufzeitimport
 * stehen, kennt in ESM kein `__dirname` und lehnt enum und Parameter-Properties ab.
 *
 *   node scripts/ts-register.cjs --check src
 *
 * listet die Dateien mit Syntax, die Node nicht wegstreichen kann (Exit-Code 1, wenn es welche gibt).
 *
 * Quelle: efa_meta, ci/templates/testhelfer/ – dort ändern und testen, dann kopieren.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- wird per `node -r` als CommonJS geladen */
'use strict';
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const nodeModule = require('node:module');
const path = require('node:path');

if (require.main === module) check(process.argv.slice(2));
else register();

function register() {
  // Vom Projekt aus auflösen, nicht vom Ablageort dieser Datei.
  const ts = nodeModule.createRequire(path.join(process.cwd(), 'package.json'))('typescript');
  const compilerOptions = {
    ...projectOptions(ts),
    module: ts.ModuleKind.CommonJS,
    moduleResolution: undefined,
    sourceMap: false,
    inlineSourceMap: true,
    inlineSources: true,
    declaration: false,
    declarationMap: false,
    composite: false,
    incremental: false,
    noEmit: false,
  };
  require.extensions['.ts'] = (mod, file) => {
    const { outputText, diagnostics } = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions, fileName: file, reportDiagnostics: true,
    });
    // Ohne diese Prüfung würde bei einem Tippfehler halb übersetzter Code laufen.
    const errors = (diagnostics ?? []).filter((d) => d.file && d.category === ts.DiagnosticCategory.Error);
    if (errors.length > 0) {
      throw new SyntaxError(ts.formatDiagnostics(errors, {
        getCanonicalFileName: (name) => name, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n',
      }));
    }
    mod._compile(outputText, file);
  };
  // `./foo.js` meint in TypeScript die Quelle `foo.ts`, so sehen es auch `tsc` und tsx.
  const resolveFilename = nodeModule._resolveFilename;
  nodeModule._resolveFilename = function (request, parent, ...rest) {
    if (/^\.\.?\/.*\.js$/.test(request) && parent?.filename?.endsWith('.ts')) {
      const source = path.resolve(path.dirname(parent.filename), `${request.slice(0, -3)}.ts`);
      if (existsSync(source)) return source;
    }
    return resolveFilename.call(this, request, parent, ...rest);
  };
  // Zeilennummern in Stacktraces beziehen sich damit auf die .ts-Datei.
  process.setSourceMapsEnabled(true);
}

/** Übersetzer-Optionen aus der tsconfig.json des Projekts, samt `extends`. */
function projectOptions(ts) {
  const file = ts.findConfigFile(process.cwd(), ts.sys.fileExists);
  if (!file) return { target: ts.ScriptTarget.ES2022, esModuleInterop: true };
  return ts.getParsedCommandLineOfConfigFile(file, {}, {
    ...ts.sys,
    readDirectory: () => [], // nur die Optionen, keine Dateiliste
    onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); },
  }).options;
}

function check(roots) {
  if (roots.length === 0) {
    console.error('Aufruf: node ts-register.cjs --check <ordner> [...]');
    process.exit(2);
  }
  let found = 0;
  for (const root of roots.filter((r) => r !== '--check')) {
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/(?<!\.d)\.ts$/.test(entry.name)) continue;
      const file = path.join(entry.parentPath, entry.name);
      if (file.split(path.sep).includes('node_modules')) continue;
      try {
        nodeModule.stripTypeScriptTypes(readFileSync(file, 'utf8'));
      } catch (error) {
        found += 1;
        console.log(`${file}: ${error.code ?? error.name}: ${String(error.message).trim().split('\n').pop()}`);
      }
    }
  }
  console.log(`${found} Datei(en) mit Syntax, die Nodes Type-Stripping nicht kann.`);
  // Kein process.exit(): Es würde eine lange Ausgabe in einer Pipe abschneiden.
  process.exitCode = found > 0 ? 1 : 0;
}

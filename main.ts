// Token Radar — the entrypoint (Node 22, standard library only).
//
// It turns the sealed snapshot into the ranked board the judge reads:
// read the snapshot, score every pre-token protocol with the radar-2
// model in lib/model.ts, write board.json and data.js, copy the static
// dashboard and the three screenshots into the output directory, and
// finish with dossier.json from the vendored make.fun library.
//
// Outside the grader's container, point it at an output directory:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';
import { boardIssue as checkBoard, buildRadar as scoreSnapshot, dataScript as renderData, parseSnapshot as readSnapshot } from './lib/model.ts';
import { buildDossier as makeDossier } from './vendor/makefun-board.ts';

// This file's own directory: the dashboard and screenshots are copied from beside it.
const rootDir = url.fileURLToPath(new url.URL('.', import.meta.url));

// The caps the gate enforces on the dossier (reference/gate.json).
const DOSSIER_TEXT_LIMIT = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_LIMITS = { max_files: 400, max_bytes: 4_194_304 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read `--flag value` or `--flag=value` from the arguments, or fall back. */
function flagValue(flag: string, fallback: string): string {
  const args = process.argv.slice(2);
  const bare = args.indexOf(`--${flag}`);
  if (bare !== -1 && bare + 1 < args.length) return args[bare + 1]!;
  const joined = args.find((a) => a.startsWith(`--${flag}=`));
  if (joined !== undefined) return joined.slice(flag.length + 3);
  return fallback;
}

/** Write a message to stderr and stop with the given status. */
function die(message: string, status: number): never {
  process.stderr.write(message);
  process.exit(status);
}

const inputGiven = flagValue('input', '/input');
const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : path.join(inputGiven, 'snapshot.json');
if (!fs.existsSync(snapshotPath)) {
  die(`token radar: no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input\n`, 2);
}
const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = readSnapshot(fs.readFileSync(snapshotPath, 'utf8'));
const { board: rows, radar: data } = scoreSnapshot(snap);
const problem = checkBoard(rows, snap);
if (problem !== null) {
  die(`token radar: the model wrote a board the gate refuses: ${problem}\n`, 1);
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'board.json'), `${JSON.stringify({ rows })}\n`);
fs.writeFileSync(path.join(outDir, 'data.js'), renderData(data));

/** Copy one directory's regular files into `dst`, skipping dot-names, and return the names copied. */
function copyDir(src: string, dst: string): string[] {
  if (!fs.existsSync(src)) return [];
  fs.mkdirSync(dst, { recursive: true });
  const names: string[] = [];
  for (const name of fs.readdirSync(src)) {
    if (name.startsWith('.')) continue;
    const srcFile = path.join(src, name);
    if (!fs.statSync(srcFile).isFile()) continue;
    fs.copyFileSync(srcFile, path.join(dst, name));
    names.push(name);
  }
  return names;
}

copyDir(path.join(rootDir, 'dashboard'), path.join(outDir, 'dashboard'));
const shots = copyDir(path.join(rootDir, 'screenshots'), path.join(outDir, 'screenshots'));
if (shots.length <= 2) {
  die(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`, 1);
}
for (const shot of shots) {
  if (!SHOT_NAME.test(shot)) {
    die(`token radar: screenshots/${shot}: a name is letters, digits and . _ -, 1 to 128 characters\n`, 1);
  }
}

// The dossier goes last: the scorer rebuilds it from this output and compares bytes.
fs.writeFileSync(
  path.join(outDir, 'dossier.json'),
  makeDossier(outDir, { text_max_bytes: DOSSIER_TEXT_LIMIT, screenshots: SHOT_LIMITS, dashboard: DASHBOARD_LIMITS }),
);

process.stdout.write(
  `token radar: ${snap.protocols.length} protocols, ${snap.watchlist.length} on the watchlist, ${rows.length} rows scored (${data.early_size} early, ${data.live_size} live set aside)\n` +
    `token radar: wrote ${path.join(outDir, 'board.json')}, ${path.join(outDir, 'data.js')}, ${path.join(outDir, 'dashboard')} (3 files), ${path.join(outDir, 'screenshots')} (${shots.length} images) and ${path.join(outDir, 'dossier.json')}\n`,
);

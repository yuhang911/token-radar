// Verify the 7 gate rows against out/ (and the sealed snapshot).
// Usage: node verify-gates.mjs <outDir> <snapshotPath> <repoRoot>
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-board.ts';

const [outDir, snapPath, repoRoot] = process.argv.slice(2);
const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));
const rows = board.rows;
const results = [];
const row = (name, pass, detail) => results.push({ name, pass, detail });

function pngDims(buf) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function jpegDims(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}

// 1. dashboard_files
{
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
  walk(join(outDir, 'dashboard'));
  const total = files.reduce((a, f) => a + statSync(f).size, 0);
  const names = files.map((f) => f.split('/').pop());
  const badName = names.find((n) => !/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(n) || n.startsWith('-'));
  const hasHtml = names.includes('index.html');
  const hasCss = names.some((n) => n.endsWith('.css'));
  const hasJs = names.some((n) => n.endsWith('.js'));
  const attrRe = /(?:src|href|action|poster|data)\s*=\s*["']https?:\/\/|@import\s+["']https?:\/\/|url\(\s*["']?https?:\/\/|import\s+(?:[^'"]*\s+from\s+)?["']https?:\/\/|require\(\s*["']https?:\/\//;
  let offender = null;
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    if (attrRe.test(text)) { offender = f; break; }
    if (/\.(css|js|html)$/.test(f) && /https?:\/\//.test(text) && /import|@import|url\(|src=|href=/.test(text)) { offender = f; break; }
  }
  const pass = hasHtml && hasCss && hasJs && files.length <= 400 && total <= 4_194_304 && !badName && !offender;
  row('dashboard_files', pass, `${files.length} files, ${total} bytes, index.html=${hasHtml} css=${hasCss} js=${hasJs}, badName=${badName ?? 'none'}, offender=${offender ?? 'none'}`);
}

// 2. board_file
{
  const snapSlugs = new Set(snap.protocols.map((p) => p.slug));
  const bad = rows.filter((r) => !snapSlugs.has(r.slug) || !r.name || !Number.isSafeInteger(r.rank) || r.rank <= 0 || !Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14 || !Array.isArray(r.farm_steps));
  const distinct = new Set(rows.map((r) => r.implied_value_usd)).size;
  const size = statSync(join(outDir, 'board.json')).size;
  const pass = rows.length >= 100 && rows.length <= 4000 && bad.length === 0 && size <= 8_388_608 && !(rows.length >= 2 && distinct === 1);
  row('board_file', pass, `${rows.length} rows, ${size} bytes, badRows=${bad.length}, distinctImplied=${distinct}`);
}

// 3. sorted_by_value
{
  const ranksOk = rows.map((r) => r.rank).sort((a, b) => a - b).every((v, i) => v === i + 1);
  const sorted = rows.every((r, i) => i === 0 || r.implied_value_usd <= rows[i - 1].implied_value_usd);
  const distinct = new Set(rows.map((r) => r.implied_value_usd)).size;
  row('sorted_by_value', ranksOk && sorted && distinct > 1, `ranks 1..N each once=${ranksOk}, non-increasing=${sorted}, distinct=${distinct}`);
}

// 4. coverage
{
  const have = new Set(rows.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !have.has(s));
  row('coverage', missing.length === 0, `${snap.watchlist.length - missing.length}/${snap.watchlist.length} watchlist slugs present${missing.length ? ', missing: ' + missing.join(',') : ''}`);
}

// 5. farm_steps
{
  let bad = 0, min = 1e9, max = 0, minN = 99, maxN = 0;
  for (const r of rows) {
    minN = Math.min(minN, r.farm_steps.length); maxN = Math.max(maxN, r.farm_steps.length);
    for (const s of r.farm_steps) { const t = s.trim().length; min = Math.min(min, t); max = Math.max(max, t); if (r.farm_steps.length < 3 || r.farm_steps.length > 12 || t < 20 || t > 600) bad++; }
  }
  row('farm_steps', bad === 0, `steps/row ${minN}..${maxN}, chars ${min}..${max}, violations=${bad}`);
}

// 6. screenshots
{
  const dir = join(outDir, 'screenshots');
  const names = readdirSync(dir).filter((n) => !n.startsWith('.'));
  const details = [];
  let pass = names.length >= 3 && names.length <= 4;
  for (const n of names) {
    const p = join(dir, n);
    const st = statSync(p);
    const buf = readFileSync(p);
    const dims = pngDims(buf) ?? jpegDims(buf);
    const ok = st.isFile() && /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(n) && st.size <= 524_288 && dims && Math.max(dims.w, dims.h) <= 1440 && Math.min(dims.w, dims.h) >= 800;
    if (!ok) pass = false;
    details.push(`${n}: ${st.size} bytes${dims ? ` ${dims.w}x${dims.h}` : ' NOT-AN-IMAGE'}`);
  }
  row('screenshots', pass, `${names.length} images — ` + details.join('; '));
}

// 7. dossier_matches
{
  const expected = Buffer.from(buildDossier(outDir, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));
  const actual = readFileSync(join(outDir, 'dossier.json'));
  const size = actual.length;
  row('dossier_matches', Buffer.compare(expected, actual) === 0 && size <= 1_572_864, `byte-equal=${Buffer.compare(expected, actual) === 0}, dossier ${size} bytes (cap 1.5 MiB)`);
}

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`);
console.log(results.every((r) => r.pass) ? 'ALL 7 GATE ROWS PASS' : 'GATE FAILURES PRESENT');
process.exit(results.every((r) => r.pass) ? 0 : 1);

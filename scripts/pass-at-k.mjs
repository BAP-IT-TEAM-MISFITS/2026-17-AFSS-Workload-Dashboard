// Runs test files k times (default 8) and reports, per test, how many runs
// passed. A test is reliable only if it passes all k runs (pass^k). pass@k
// (passed at least once) is shown too, so flaky tests stand out.
//
//   node scripts/pass-at-k.mjs                      # unit + feature tests, k=8
//   node scripts/pass-at-k.mjs --live               # also live checks (preview must be running)
//   node scripts/pass-at-k.mjs -k 3 scripts/live.test.mjs
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const kIndex = args.indexOf('-k');
const k = kIndex >= 0 ? Number(args.splice(kIndex, 2)[1]) : 8;
const live = args.includes('--live');
let files = args.filter(a => !a.startsWith('--'));
if (!files.length) files = ['scripts/accuracy.test.mjs', 'scripts/workforce.test.mjs', 'scripts/features.test.mjs', ...(live ? ['scripts/live.test.mjs'] : [])];
if (!Number.isInteger(k) || k < 1) throw new Error('-k must be a positive integer');

const results = new Map(); // "file › test" -> { pass, fail, ms[] , lastError }
let crashedRuns = 0;

for (const file of files) {
  for (let run = 1; run <= k; run++) {
    process.stdout.write(`\r${file}  run ${run}/${k}   `);
    const out = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-concurrency=1', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const lines = out.stdout.split(/\r?\n/);
    let seen = 0;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s*(not ok|ok) \d+ - (.+?)(?: # .*)?$/);
      if (!m || /\.test\.mjs$/.test(m[2])) continue;
      seen++;
      const key = `${file.replace(/^scripts\//, '')} › ${m[2]}`;
      const r = results.get(key) ?? { pass: 0, fail: 0, ms: [], lastError: '' };
      const dur = lines.slice(i + 1, i + 8).join('\n').match(/duration_ms: ([\d.]+)/);
      if (dur) r.ms.push(Number(dur[1]));
      if (m[1] === 'ok') r.pass++;
      else {
        r.fail++;
        r.lastError = (lines.slice(i + 1, i + 20).join('\n').match(/error: \|?-?\s*\n?\s*(.+)/)?.[1] ?? '').trim().slice(0, 160);
      }
      results.set(key, r);
    }
    if (!seen) { crashedRuns++; console.error(`\n${file} run ${run}: no test results (exit ${out.status})\n${out.stderr.slice(0, 600)}`); }
  }
}

process.stdout.write('\r' + ' '.repeat(80) + '\r');
const rows = [...results.entries()];
const reliable = rows.filter(([, r]) => r.pass === k && r.fail === 0);
const flaky = rows.filter(([, r]) => r.pass > 0 && r.fail > 0);
const broken = rows.filter(([, r]) => r.pass === 0);
const median = ms => ms.length ? [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)] : 0;

console.log(`pass@${k} report — ${rows.length} tests x ${k} runs\n`);
for (const [name, r] of rows) {
  const mark = r.pass === k ? 'PASS' : r.pass > 0 ? 'FLAKY' : 'FAIL';
  console.log(`${mark.padEnd(5)} ${String(r.pass).padStart(2)}/${k}  ${String(Math.round(median(r.ms))).padStart(6)}ms  ${name}`);
  if (r.fail) console.log(`             last error: ${r.lastError}`);
}
console.log(`\npass^${k} (all ${k} runs pass): ${reliable.length}/${rows.length}`);
console.log(`pass@${k} (passes at least once): ${rows.length - broken.length}/${rows.length}`);
if (flaky.length) console.log(`flaky: ${flaky.length}`);
if (crashedRuns) console.log(`runs with no results: ${crashedRuns}`);
process.exit(reliable.length === rows.length && !crashedRuns ? 0 : 1);

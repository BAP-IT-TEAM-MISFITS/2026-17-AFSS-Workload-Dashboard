import { writeFileSync } from 'node:fs';
import nextEnv from '@next/env';
import jwt from 'next-auth/jwt';
nextEnv.loadEnvConfig(process.cwd());
const token = await jwt.encode({ secret: process.env.NEXTAUTH_SECRET, token: { name: 'Local freshness check', email: 'review@localhost' }, maxAge: 3600 });
const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).slice(0, 7);
const [year, number] = month.split('-');
const paths = [`/api/tech-support?year=${year}&month=${number}`, `/api/afac-prospect?year=${year}&month=${number}`, '/api/data?company=1&stage=Pending'];
const results = await Promise.all(paths.map(async path => {
  const start = Date.now();
  try {
    const response = await fetch('http://localhost:3000' + path + (process.argv.includes('--force') ? '&force=1' : ''), { headers: { Cookie: `next-auth.session-token=${token}` }, signal: AbortSignal.timeout(300000) });
    await response.arrayBuffer();
    const result = { path, status: response.status, stale: response.headers.get('X-AFSS-Stale'), snapshotAt: response.headers.get('X-AFSS-Snapshot-At'), elapsedMs: Date.now() - start };
    console.log(JSON.stringify(result));
    return result;
  } catch (error) { const result = { path, error: error.name, elapsedMs: Date.now() - start }; console.log(JSON.stringify(result)); return result; }
}));
writeFileSync('artifacts/source-freshness-verification.json', JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
if (results.some(result => result.status !== 200 || result.stale !== '0')) process.exitCode = 1;

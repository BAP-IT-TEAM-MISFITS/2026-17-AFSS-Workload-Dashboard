import { spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import nextEnv from '@next/env';

// Keep the optimized preview bound to localhost, with cloud persistence and
// deployment warmup disabled. Authentication and Simpro reads stay enabled.
nextEnv.loadEnvConfig(process.cwd());
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const child = spawn(process.execPath, ['.next/standalone/server.js'], {
  stdio: 'inherit',
  env: { ...process.env, AFSS_WORKFORCE_HISTORY_DIR: resolve('data/workforce-history'), HOSTNAME: '127.0.0.1', PORT: '3000', AFSS_LOCAL_ONLY: '1', GCS_BUCKET: '', NEXTAUTH_URL: 'http://localhost:3000', NEXT_TELEMETRY_DISABLED: '1' },
});
child.on('exit', code => { process.exitCode = code ?? 1; });

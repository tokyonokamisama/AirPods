import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export default function globalSetup() {
  const dir = join(process.cwd(), 'tests', 'fixtures', 'generated');
  if (!existsSync(join(dir, 'multi.zip')) || !existsSync(join(dir, 'edge-cases.xml')) || !existsSync(join(dir, 'cleanup.zip'))) {
    execSync('npx tsx scripts/gen-synthetic.ts', { stdio: 'inherit' });
  }
  if (!existsSync(join(dir, 'large-300MB.zip'))) {
    execSync('npx tsx scripts/gen-synthetic.ts --large 300', { stdio: 'inherit' });
  }
  if (!existsSync(join(process.cwd(), 'dist', 'index.html'))) {
    throw new Error('dist/ not found — run `npm run build` before `npm run test:e2e`.');
  }
}

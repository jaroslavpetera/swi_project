// Závěrečné odevzdání — sestaví ZIP pro LMS z commitnutého stavu (git archive), ne z pracovního adresáře.
// Do ZIPu tak nepatří node_modules, .local (DB), .env ani necommitnuté soubory; obsahuje SUBMISSION.md v kořeni.
// Použití: npm run submission:zip   → SWI_Hospoda_Devs.zip v kořeni projektu + commit a SHA-256 na výstupu
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { root, run } from './lib/runtime.mjs';

const output = path.join(root, 'SWI_Hospoda_Devs.zip');
const status = await run('git', ['status', '--porcelain', '--untracked-files=no'], { capture: true });
if (status.output.trim()) {
  console.error('Pracovní strom obsahuje necommitnuté změny — nejdřív commit, ať ZIP odpovídá identifikované verzi:\n' + status.output);
  process.exit(1);
}
const commit = (await run('git', ['rev-parse', 'HEAD'], { capture: true })).output.trim();
const tags = (await run('git', ['tag', '--points-at', 'HEAD'], { capture: true })).output.trim();
await run('git', ['archive', '--format=zip', '--prefix=swi_project/', '-o', output, 'HEAD'], { capture: true });
const sha256 = createHash('sha256').update(readFileSync(output)).digest('hex');
console.log(JSON.stringify({ zip: path.basename(output), commit, tags: tags || null, sha256 }, null, 2));

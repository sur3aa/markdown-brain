// Puts one fault at a time into brain.mjs and runs the tests. A fault that no test notices is a gap in the tests.
//   node tools/break-it.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const FILE = new URL('../brain.mjs', import.meta.url), good = fs.readFileSync(FILE, 'utf8'), text = good.replace(/\r\n/g, '\n');
const FAULTS = [
  ['a new note replaces one with the same name', "{ flag: 'wx' }", "{ flag: 'w' }"],
  ['accents are kept when searching', ".replace(/\\p{M}/gu, '')", ''],
  ['a title match is worth nothing extra', '(title.includes(t) ? 10 : 0)', '0'],
  ['passwords are not refused', 'if (SECRET.test(t)) fail(', 'if (false) fail('],
  ['the title is not checked for passwords', '[title, body || old,', '[body || old,'],
  ['the old text is not checked for passwords', '[title, body || old,', '[title, body,'],
  ['the original is read as text, not bytes', 'const raw = fs.readFileSync(s)', "const raw = fs.readFileSync(s, 'utf8')"],
  ['the inbox note stays after filing', 'fs.unlinkSync(s);', ''],
  ['notes can be filed outside the vault', "for (const x of [s, d]) if (!x.startsWith(VAULT + path.sep))", 'for (const x of [s]) if (!x.startsWith(VAULT + path.sep))'],
  ['notes can be filed in a hidden folder', "SKIP.has(x) || x.startsWith('.')", 'false'],
  ['broken links are not listed', 'broken.push(`${n.rel} -> ${m[1]}`)', 'void 0'],
  ['a loss is only noticed on the first night', '.find(m => !m.notesLost)', '[0]'],
  ['a moved note counts as lost', ' && !now.has(good[f])', ''],
  ['small vaults are not protected', 'gone.length >= 5', 'gone.length > 20'],
  ['old backups are thinned after a loss', 'gone ? [] : prune(root)', 'prune(root)'],
  ['--accept does nothing', 'accept ? 0 : lost(', 'false ? 0 : lost('],
  ['a damaged backup passes', 'else if (await hash(p) !== h) bad.push(`changed: ${f}`);', ''],
  ['a backup can write outside the folder', 'if (!p.startsWith(d + path.sep)) fail(', 'if (false) fail('],
  ['two quick backups can be listed in the wrong order', "{ numeric: true }", '{}'],
  ['the monthly backup is thinned out too', 'if (!mo.has(m)) {', 'if (false) {'],
];

let missed = 0;
try {
  for (const [what, from, to] of FAULTS) {
    if (text.split(from).length !== 2) throw new Error(`"${what}" should match exactly one place in brain.mjs`);
    fs.writeFileSync(FILE, text.replace(from, () => to));
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'test/brain.test.mjs'], { encoding: 'utf8', cwd: new URL('..', import.meta.url), timeout: 120000 });
    const noticed = /^# pass [1-9]/m.test(run.stdout) && /^# fail [1-9]/m.test(run.stdout); // some tests must still pass: a file that can't load proves nothing
    if (!noticed) missed++;
    console.log(noticed ? 'noticed' : 'MISSED ', what);
  }
} finally { fs.writeFileSync(FILE, good); }
console.log(`${FAULTS.length - missed} of ${FAULTS.length} faults noticed`);
process.exitCode = missed ? 1 : 0;

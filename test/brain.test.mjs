import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-brain-'));
process.env.BRAIN_VAULT = path.join(tmp, 'vault');
process.env.BRAIN_BACKUP_DIR = path.join(tmp, 'backups');
fs.mkdirSync(process.env.BRAIN_VAULT);
const b = await import('../brain.mjs');
const at = r => path.join(b.VAULT, r);
const put = (r, t) => { fs.mkdirSync(path.dirname(at(r)), { recursive: true }); fs.writeFileSync(at(r), t); };
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('search puts a title match above a body match', () => {
  put('09 - Knowledge/DNS records.md', '# DNS records\n\nHow a name becomes an address.\n');
  put('09 - Knowledge/Email.md', '# Email\n\nMail needs dns set up first.\n');
  assert.deepEqual(b.search('dns').map(r => path.basename(r.rel)), ['DNS records.md', 'Email.md']);
  assert.deepEqual(b.search('nothingmatches'), []);
});

test('capture refuses text that looks like a password', () => {
  assert.throws(() => b.capture('password: hunter2hunter2xyz'), /password, key or token/);
});

test('filing an inbox note archives the original unchanged', () => {
  const src = b.capture('Idea: a printer checklist');
  const before = fs.readFileSync(at(src), 'utf8');
  const { out, orig } = b.file(src, '10 - Ideas', { title: 'Printer checklist' });
  assert.equal(fs.readFileSync(at(orig), 'utf8'), before);
  assert.ok(fs.existsSync(at(out)));
  assert.ok(!fs.existsSync(at(src)));
});

test('a note cannot be filed outside the vault', () => {
  const src = b.capture('Another idea about labels');
  assert.throws(() => b.file(src, '../outside'), /outside the vault/);
});

test('check reports broken links', () => {
  put('09 - Knowledge/Links.md', 'See [[Email]] and [[Missing note]].\n');
  assert.deepEqual(b.lint().broken, ['09 - Knowledge/Links.md -> Missing note']);
});

test('backup verifies, restores, and notices a damaged copy', async () => {
  const s = await b.backup();
  const name = path.basename(s.snapshot);
  assert.equal((await b.verify(name)).ok, true);
  const dest = path.join(tmp, 'restored');
  assert.equal((await b.restore(name, dest)).restored, s.files);
  assert.equal(fs.readFileSync(path.join(dest, '09 - Knowledge', 'Email.md'), 'utf8'), fs.readFileSync(at('09 - Knowledge/Email.md'), 'utf8'));
  fs.writeFileSync(path.join(s.snapshot, '09 - Knowledge', 'Email.md'), 'damaged');
  const v = await b.verify(name);
  assert.equal(v.ok, false);
  assert.deepEqual(v.problems, ['changed: 09 - Knowledge/Email.md']);
});

test('old backups thin out but one a month is kept', () => {
  const keep = b.keepers(['2026-01-05 010000', '2026-01-20 010000', '2026-06-29 010000', '2026-06-30 010000'], new Date('2026-07-01T12:00:00'));
  assert.deepEqual([...keep].sort(), ['2026-01-20 010000', '2026-06-29 010000', '2026-06-30 010000']);
});

test('search finds accents and Arabic however they are typed', () => {
  b.capture('Meeting at the café about أحمد and his printer');
  for (const q of ['café', 'cafe', 'CAFÉ', 'cafe\u0301', 'أحمد', 'احمد', 'أَحْمَد']) assert.ok(b.search(q).length, `nothing found for ${q}`);
});

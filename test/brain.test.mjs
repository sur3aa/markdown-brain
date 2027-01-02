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
  put('09 - Knowledge/Email.md', '# Email needs dns\n\nSet up dns first, then mail.\n');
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

test('after a mass deletion, old backups are kept every night until the notes are back', async () => {
  const root = process.env.BRAIN_BACKUP_DIR, old = ['2026-03-02 010000', '2026-03-03 010000'];
  for (let i = 0; i < 60; i++) put(`14 - Reference/Lost ${i}.md`, `Note number ${i}.\n`);
  const first = path.basename((await b.backup()).snapshot);
  for (const n of old) fs.cpSync(path.join(root, first), path.join(root, n), { recursive: true });
  const kept = () => old.filter(n => fs.existsSync(path.join(root, n)));
  fs.rmSync(at('14 - Reference'), { recursive: true });
  for (const night of [1, 2, 3]) {
    assert.match((await b.backup()).warning || 'no warning', /^60 notes disappeared/, `night ${night}`);
    assert.deepEqual(kept(), old, `night ${night}`);
  }
  await b.restore(first, path.join(tmp, 'rescued'));
  fs.cpSync(path.join(tmp, 'rescued', '14 - Reference'), at('14 - Reference'), { recursive: true });
  assert.equal((await b.backup()).warning, null);
  assert.deepEqual(kept(), [old[1]]); // one a month, as usual
});

test('a deletion that was meant can be accepted', async () => {
  fs.rmSync(at('14 - Reference'), { recursive: true });
  assert.match((await b.backup()).warning, /backup --accept/);
  assert.equal((await b.backup({ accept: true })).warning, null);
  assert.equal((await b.backup()).warning, null);
});

test('a small vault gets the same protection, and moving notes is not losing them', async () => {
  for (let i = 0; i < 12; i++) put(`14 - Reference/Small ${i}.md`, `Small note ${i}.\n`);
  await b.backup({ accept: true });
  fs.renameSync(at('14 - Reference'), at('Moved'));
  assert.equal((await b.backup()).warning, null);
  fs.rmSync(at('Moved'), { recursive: true });
  assert.match((await b.backup()).warning || 'no warning', /^12 notes disappeared/);
  await b.backup({ accept: true });
});

test('filing keeps the exact bytes, even when they are not valid text', () => {
  const src = b.capture('A note that came from an old program'), bytes = Buffer.from([0xff, 0xfe, 0x41, 0x00, 0xe9]);
  fs.writeFileSync(at(src), bytes);
  assert.deepEqual(fs.readFileSync(at(b.file(src, '10 - Ideas').orig)), bytes);
});

test('a password is refused in a title, and in a note that was edited by hand', () => {
  const secret = 'password: hunter2hunter2xyz', src = b.capture('The printer login');
  assert.throws(() => b.file(src, '10 - Ideas', { title: secret }), /password, key or token/);
  assert.throws(() => b.decision('-', secret, 'Because.'), /password, key or token/);
  fs.appendFileSync(at(src), `\n${secret}\n`);
  assert.throws(() => b.file(src, '10 - Ideas'), /password, key or token/);
  assert.ok(fs.existsSync(at(src)));
});

test('a note cannot be filed where search never looks', () => {
  const src = b.capture('An idea that would vanish');
  for (const d of ['.obsidian', '10 - Ideas/.hidden', 'node_modules/x']) assert.throws(() => b.file(src, d), /hidden folder/, d);
  assert.ok(fs.existsSync(at(src)));
});

test('a backup list cannot send a file outside the restore folder', async () => {
  const s = await b.backup(), man = path.join(s.snapshot, 'backup-manifest.json'), m = JSON.parse(fs.readFileSync(man, 'utf8'));
  const note = '09 - Knowledge/DNS records.md';
  fs.copyFileSync(path.join(s.snapshot, note), path.join(process.env.BRAIN_BACKUP_DIR, 'escaped.md'));
  m.files = { '../escaped.md': m.files[note] };
  fs.writeFileSync(man, JSON.stringify(m));
  await assert.rejects(b.restore(path.basename(s.snapshot), path.join(tmp, 'target')), /outside the folder/);
  assert.ok(!fs.existsSync(path.join(tmp, 'escaped.md')));
});

test('two notes with the same name are both kept', () => {
  const [one, two] = ['The first text', 'The second text'].map(t => b.decision('-', 'Same title', t));
  assert.notEqual(one, two);
  assert.match(fs.readFileSync(at(one), 'utf8'), /The first text/);
  assert.match(fs.readFileSync(at(two), 'utf8'), /The second text/);
});

test('backups made in the same second stay in order', () => {
  const root = path.join(tmp, 'many'), names = ['', ' 2', ' 3', ' 10'].map(n => `2026-01-05 010000${n}`);
  for (const n of names) { fs.mkdirSync(path.join(root, n), { recursive: true }); fs.writeFileSync(path.join(root, n, 'backup-manifest.json'), '{}'); }
  assert.deepEqual(b.snapshots(root), names);
});

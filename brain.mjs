#!/usr/bin/env node
// Markdown Brain - local helper. No dependencies, no network. Everything it reads and writes is plain Markdown.
// Run "node brain.mjs help" for the commands.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const VAULT = process.env.BRAIN_VAULT ? path.resolve(process.env.BRAIN_VAULT) : process.cwd();
const SYS = '99 - System', INBOX = '01 - Inbox', PROJECTS = '05 - Projects', TEMPLATES = '90 - Templates';
const ORIGINALS = `${SYS}/Archive/Inbox originals`;
const SKIP = new Set(['.obsidian', '.git', '.trash', 'node_modules', '.claude']);
const NOT_KNOWLEDGE = [TEMPLATES + '/', `${SYS}/Archive/`, `${SYS}/Audit Log/`, `${SYS}/Session Log/`], TOOLS = `${SYS}/Brain Tools/`;
const abs = (...p) => path.join(VAULT, ...p);
const rel = p => path.relative(VAULT, p).split(path.sep).join('/');
const pad = n => String(n).padStart(2, '0');
const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d = new Date()) => `${day(d)} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const isoWeek = (d = new Date()) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return `${t.getUTCFullYear()}-W${pad(Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7))}`;
};
const read = p => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const safeName = s => s.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Untitled';
const fail = m => { throw new Error(m); };

// Never overwrites: adds " 2", " 3"... when the name is taken.
function writeNew(relPath, text) {
  const ext = path.extname(relPath), base = relPath.slice(0, -ext.length || undefined);
  for (let i = 1; ; i++) {
    const r = i === 1 ? relPath : `${base} ${i}${ext}`;
    fs.mkdirSync(path.dirname(abs(r)), { recursive: true });
    try { fs.writeFileSync(abs(r), text, { flag: 'wx' }); return r; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
function appendLog(folder, title, line) {
  const r = `${SYS}/${folder}/${title} ${day().slice(0, 7)}.md`;
  fs.mkdirSync(path.dirname(abs(r)), { recursive: true });
  if (!fs.existsSync(abs(r))) fs.writeFileSync(abs(r), `---\ntype: log\n---\n\n# ${title} ${day().slice(0, 7)}\n\n`);
  fs.appendFileSync(abs(r), line.replace(/\n/g, ' ') + '\n');
}
const audit = (action, detail) => appendLog('Audit Log', 'Audit', `- ${day()} ${clock()} | ${action} | ${detail}`);

export function walk(dir = VAULT, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink() || SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
export function parse(text) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text), fm = {};
  if (m) {
    let key = null;
    for (const line of m[1].split('\n')) {
      const kv = /^([\w-]+):\s*(.*)$/.exec(line), li = /^\s+-\s+(.*)$/.exec(line);
      const un = v => v.trim().replace(/^(["'])(.*)\1$/, '$2');
      if (li && key) { if (!Array.isArray(fm[key])) fm[key] = []; fm[key].push(un(li[1])); }
      else if (kv) { key = kv[1]; const v = kv[2].trim(); fm[key] = /^\[.*\]$/.test(v) && !v.startsWith('[[') ? v.slice(1, -1).split(',').map(un).filter(Boolean) : un(v); }
    }
  }
  return { fm, body: m ? text.slice(m[0].length) : text };
}
const list = v => Array.isArray(v) ? v : v ? [v] : [];
function notes({ all = false } = {}) {
  return walk().filter(p => p.endsWith('.md')).map(p => ({ p, rel: rel(p), name: path.basename(p, '.md') })).filter(n => !n.rel.startsWith(TOOLS))
    .filter(n => all || !NOT_KNOWLEDGE.some(x => n.rel.startsWith(x)))
    .map(n => ({ ...n, ...parse(read(n.p)), mtime: fs.statSync(n.p).mtimeMs }));
}
const projects = () => {
  const root = abs(PROJECTS);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).flatMap(e => {
    const hub = path.join(root, e.name, `${e.name}.md`);
    if (!fs.existsSync(hub)) return [];
    const { fm, body } = parse(read(hub));
    return fm.type === 'project' ? [{ name: e.name, folder: `${PROJECTS}/${e.name}`, hub, fm, body, paths: list(fm.paths) }] : [];
  });
};
const norm = p => path.win32.normalize(String(p)).replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
export function projectFor(cwd) {
  const c = norm(cwd); let best = null, len = -1;
  for (const pr of projects()) for (const p of pr.paths) {
    const n = norm(p);
    if ((c === n || c.startsWith(n + '\\')) && n.length > len) { best = pr; len = n.length; }
  }
  return best;
}
const findProject = name => projects().find(p => p.name.toLowerCase() === String(name || '').toLowerCase() || list(p.fm.aliases).some(a => a.toLowerCase() === String(name).toLowerCase()))
  || fail(`No registered project called "${name}". Known: ${projects().map(p => p.name).join(', ') || 'none'}`);
const git = (cwd, ...a) => { try { return execFileSync('git', ['-C', cwd, '--no-optional-locks', ...a], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim(); } catch { return ''; } };
const latestHandoff = pr => {
  const d = abs(pr.folder, 'Handoffs');
  if (!fs.existsSync(d)) return null;
  const f = fs.readdirSync(d).filter(x => /^\d{4}-\d\d-\d\d.*\.md$/.test(x)).sort().pop();
  return f ? path.join(d, f) : null;
};
const clip = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + ' [...cut, open the note for the rest]';
const openTasks = (text) => text.split('\n').filter(l => /^\s*[-*] \[ \] \S/.test(l)).map(l => l.trim());

// ---------- context ----------
export function context(cwd) {
  const out = [], pr = projectFor(cwd), idx = abs('15 - AI Memory', 'AI Memory Index.md');
  out.push(`Markdown Brain vault: ${VAULT}`);
  if (fs.existsSync(idx)) out.push(clip(parse(read(idx)).body.trim(), 1800));
  if (!pr) {
    out.push(`This folder is not a registered project. Registered: ${projects().map(p => p.name).join(', ') || 'none'}.`);
    return out.join('\n\n');
  }
  out.push(`## Current project: ${pr.name} (hub: ${rel(pr.hub)})`, clip(pr.body.trim(), 1800));
  const h = latestHandoff(pr);
  if (hasOrchestrator(cwd)) out.push(`Claude Orchestrator runs in this folder: it recovers the last session and writes the handoffs, and they are copied to the vault automatically. Follow the orchestrator, and don't write a separate /brain-handoff.${h ? ` Newest in the vault: ${rel(h)}` : ''}`);
  else out.push(h ? `## Latest handoff (${rel(h)})\n${clip(parse(read(h)).body.trim(), 2200)}` : 'No handoff has been written for this project yet.');
  const tf = abs(pr.folder, `${pr.name} - Tasks.md`);
  const t = fs.existsSync(tf) ? openTasks(read(tf)) : [];
  if (t.length) out.push(`## Open tasks (${t.length})\n${t.slice(0, 12).join('\n')}`);
  const dd = abs(pr.folder, 'Decisions');
  const ds = fs.existsSync(dd) ? fs.readdirSync(dd).filter(f => f.endsWith('.md')).sort().reverse().slice(0, 5) : [];
  if (ds.length) out.push(`## Recent decisions\n${ds.map(d => '- ' + d.slice(0, -3)).join('\n')}`);
  const br = git(cwd, 'branch', '--show-current');
  if (br) {
    const since = h ? fs.statSync(h).mtime.toISOString() : '';
    const log = since ? git(cwd, 'log', '--oneline', '-n', '8', `--since=${since}`) : '';
    out.push(`Git branch: ${br}. Uncommitted files: ${git(cwd, 'status', '--porcelain').split('\n').filter(Boolean).length}.${log ? ` Commits since the last handoff (it may be out of date):\n${log}` : ''}`);
  }
  return out.join('\n\n');
}

// ---------- orchestrator handoffs ----------
// Claude Orchestrator writes its own handoffs in <project>/.claude/orchestrator/handoffs. They are only ever read here.
const orchDir = p => path.join(p, '.claude', 'orchestrator', 'handoffs');
const hasOrchestrator = p => fs.existsSync(orchDir(p));
export function sync() {
  const out = [];
  for (const pr of projects()) for (const p of pr.paths) {
    if (!hasOrchestrator(p)) continue;
    for (const f of fs.readdirSync(orchDir(p)).filter(x => /^M-\d+-notes\.md$/.test(x)).sort()) {
      const id = f.slice(0, -'-notes.md'.length), file = path.join(orchDir(p), f), body = read(file).trim();
      if (body.length < 200) continue; // a template that nobody has filled in yet
      const tag = `${pr.name} orchestrator ${id}${p === pr.paths.find(hasOrchestrator) ? '' : ' ' + safeName(path.basename(p))}`;
      const dir = abs(pr.folder, 'Handoffs'); fs.mkdirSync(dir, { recursive: true });
      const old = fs.readdirSync(dir).find(x => x.endsWith(` ${tag}.md`)), when = fs.statSync(file).mtime;
      if (SECRET.test(body)) { if (!old) out.push(`${id} was not copied: it may contain a password or key`); continue; }
      const text = `---\ntype: handoff\nproject: "[[${pr.name}]]"\ncreated: ${day(when)}\ngenerated: true\n---\n\n> [!info] Copied from Claude Orchestrator\n> Source: \`${file}\`. It was true on ${day(when)}, so check the code before relying on it.\n\n${body}\n\nPart of [[${pr.name}]].\n`;
      if (!old) out.push(`copied ${writeNew(`${pr.folder}/Handoffs/${stamp(when)} ${tag}.md`, text)}`);
      else if (read(path.join(dir, old)) !== text && parse(read(path.join(dir, old))).fm.generated === 'true') { fs.writeFileSync(path.join(dir, old), text); out.push(`updated ${old}`); }
    }
  }
  for (const x of out) audit('orchestrator handoff', x);
  return out;
}

// ---------- search ----------
// Takes accents and Arabic marks off, so café and cafe, or أحمد and احمد, are the same word.
const fold = s => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
const words = s => fold(s).match(/[\p{L}\p{N}]{2,}/gu) || [];
export function search(q, { project, limit = 8 } = {}) {
  const terms = [...new Set(words(q))];
  if (!terms.length) return [];
  const pre = project ? findProject(project).folder + '/' : '';
  return notes().filter(n => n.rel.startsWith(pre)).map(n => {
    const title = fold(n.name + ' ' + list(n.fm.aliases).join(' ') + ' ' + list(n.fm.tags).join(' ')), body = fold(n.body);
    const heads = fold((n.body.match(/^#+ .*/gm) || []).join(' '));
    let score = 0, hit = 0;
    for (const t of terms) {
      const c = body.split(t).length - 1;
      const s = (title.includes(t) ? 10 : 0) + (heads.includes(t) ? 4 : 0) + Math.min(c, 5);
      if (s) hit++; score += s;
    }
    const line = n.body.split('\n').find(l => terms.some(t => fold(l).includes(t)) && !l.startsWith('#')) || '';
    return { rel: n.rel, score: score * (hit / terms.length) * (n.fm.generated === 'true' ? 0.5 : 1), snippet: clip(line.trim(), 160) };
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel)).slice(0, limit);
}

// ---------- capture and inbox ----------
const SECRET = /(-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abpr]-[A-Za-z0-9-]{10,}|\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.|\bsb_secret_[A-Za-z0-9_-]{10,}|(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["']?(?=[^\s"']*\d)[^\s"'<>{}]{12,})/i;
const noSecrets = t => { if (SECRET.test(t)) fail('Not saved: this looks like it contains a password, key or token. Keep secrets in your password manager.'); };
export function capture(text, source = 'manual') {
  if (!text.trim()) fail('Nothing to capture.');
  noSecrets(text);
  const title = safeName(text.trim().split('\n')[0].replace(/^#+\s*/, '').split(/\s+/).slice(0, 9).join(' '));
  const r = writeNew(`${INBOX}/${stamp()} ${title}.md`, `---\ntype: inbox\nstatus: unprocessed\ncreated: ${day()}\nsource: ${source}\n---\n\n${text.trim()}\n`);
  audit('capture', r); return r;
}
const RULES = [
  ['12 - Meetings', /\b(meeting|met with|call with|agenda|minutes)\b/i], ['16 - Decisions', /\b(decided|decision|going with|we chose|i chose)\b/i],
  ['10 - Ideas', /\b(idea|what if|maybe we could|could build)\b/i], ['08 - Learning', /\b(learn(ed|ing)?|course|lesson|tutorial|study|book)\b/i],
  ['07 - Work and Career', /\b(job|cv|resume|interview|recruiter|career)\b/i], ['06 - Business', /\b(client|invoice|price|pricing|revenue|freelance|business|customer)\b/i],
  ['04 - Life Goals', /\b(goal|by the end of|this year i)\b/i], ['13 - Resources', /https?:\/\//i]];
const shingles = t => { const w = words(t), s = new Set(); for (let i = 0; i < w.length - 2; i++) s.add(w.slice(i, i + 3).join(' ')); return s; };
const overlap = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); };
export function inbox() {
  const all = notes(), items = all.filter(n => n.rel.startsWith(INBOX + '/') && n.fm.type === 'inbox'), prs = projects();
  const rest = all.filter(n => !n.rel.startsWith(INBOX + '/')).map(n => ({ ...n, sh: shingles(n.body) }));
  return items.map(n => {
    const t = n.body, sh = shingles(t), low = t.toLowerCase();
    const project = prs.find(p => [p.name, ...list(p.fm.aliases)].some(a => new RegExp(`(^|[^\\p{L}])${a.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(low)));
    return {
      note: n.rel, project: project?.name || null, suggestedFolder: project ? project.folder : (RULES.find(([, re]) => re.test(t)) || ['09 - Knowledge'])[0],
      looksLikeDecision: RULES[1][1].test(t), tasks: t.split('\n').filter(l => /^\s*[-*] \[ \]|^\s*(todo|need to|must|remember to)\b/i.test(l)).map(l => l.trim()),
      related: search(t.slice(0, 300), { limit: 12 }).filter(r => !r.rel.startsWith(INBOX)).slice(0, 4).map(r => r.rel),
      possibleDuplicates: rest.filter(r => overlap(sh, r.sh) > 0.6).map(r => r.rel)
    };
  });
}
// Files an inbox note. The untouched original is archived first, and an existing note is never overwritten.
export function file(src, destFolder, { title, body, type = 'note', tags = [], links = [] } = {}) {
  const s = path.resolve(VAULT, src), d = path.resolve(VAULT, destFolder);
  for (const x of [s, d]) if (!x.startsWith(VAULT + path.sep)) fail('Path is outside the vault.');
  if (rel(d).split('/').some(x => SKIP.has(x) || x.startsWith('.'))) fail('Not filed: search never looks in a hidden folder, so the note would seem to vanish.');
  if (!rel(s).startsWith(INBOX + '/') || !fs.existsSync(s)) fail(`Not an inbox note: ${src}`);
  const raw = fs.readFileSync(s), { fm, body: old } = parse(read(s)); // raw is the exact bytes, whatever they are
  noSecrets([title, body || old, ...tags, ...links].filter(Boolean).join('\n'));
  const orig = writeNew(`${ORIGINALS}/${path.basename(s)}`, raw), oname = path.basename(orig, '.md');
  const name = safeName(title || path.basename(s, '.md').replace(/^\d{4}-\d\d-\d\d \d{6} /, ''));
  const text = `---\ntype: ${type}\ncreated: ${fm.created || day()}\nupdated: ${day()}\ntags: [${tags.join(', ')}]\n---\n\n# ${name}\n\n${(body || old).trim()}\n\n${links.length ? `Related: ${links.map(l => `[[${l}]]`).join(', ')}\n\n` : ''}Original capture: [[${oname}]]\n`;
  const out = writeNew(`${rel(d)}/${name}.md`, text);
  fs.unlinkSync(s); // safe: the byte-identical original was written to the archive above
  audit('file inbox note', `${rel(s)} -> ${out}; original kept at ${orig}`);
  return { out, orig };
}

// ---------- health check ----------
export function lint({ staleDays = 120 } = {}) {
  const files = walk().map(rel), ns = notes({ all: true }), names = new Map();
  for (const f of files) { const b = path.basename(f).toLowerCase(); for (const k of [b, b.replace(/\.md$/, '')]) names.set(k, [...(names.get(k) || []), f]); }
  for (const n of ns) for (const a of list(n.fm.aliases)) if (!names.has(a.toLowerCase())) names.set(a.toLowerCase(), [n.rel]);
  const paths = new Set(files.flatMap(f => [f.toLowerCase(), f.toLowerCase().replace(/\.md$/, '')]));
  const broken = [], secrets = [], stale = [], linked = new Set();
  const ignore = n => n.rel.startsWith(TEMPLATES + '/') || n.rel.startsWith(`${SYS}/Archive/`) || n.rel.startsWith(`${SYS}/Audit Log/`);
  for (const n of ns) {
    if (SECRET.test(n.body)) secrets.push(n.rel);
    if (ignore(n)) continue;
    const t = n.body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    for (const m of t.matchAll(/\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\\?\|[^\]]*)?\]\]/g)) {
      const k = m[1].replace(/\\$/, '').trim().toLowerCase(); if (!k) continue;
      if (k.includes('/') ? !paths.has(k) : !names.has(k)) broken.push(`${n.rel} -> ${m[1]}`); else for (const f of (names.get(k) || [])) linked.add(f);
    }
    const u = n.fm.updated || n.fm.reviewed;
    if (/^(active|current)$/i.test(n.fm.status || '') && u && (Date.now() - Date.parse(u)) / 864e5 > staleDays) stale.push(`${n.rel} (last updated ${u})`);
  }
  const k = ns.filter(n => !ignore(n) && !['log', 'dashboard'].includes(n.fm.type) && n.fm.generated !== 'true' && words(n.body).length > 25).map(n => ({ rel: n.rel, sh: shingles(n.body.replace(/^>.*$/gm, '').replace(/^(Part of|Up:|Related:).*$/gm, '')) })).filter(n => n.sh.size > 15);
  // Shared-shingle index, so this stays fast with thousands of notes.
  const inv = new Map(), pairs = new Map();
  k.forEach((n, i) => { for (const s of n.sh) inv.has(s) ? inv.get(s).push(i) : inv.set(s, [i]); });
  for (const ids of inv.values()) if (ids.length > 1 && ids.length < 12) for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) { const key = ids[a] * 1e6 + ids[b]; pairs.set(key, (pairs.get(key) || 0) + 1); }
  const dup = [...pairs].filter(([key, c]) => c / Math.min(k[Math.floor(key / 1e6)].sh.size, k[key % 1e6].sh.size) > 0.7).map(([key]) => `${k[Math.floor(key / 1e6)].rel} ~ ${k[key % 1e6].rel}`);
  const orphans = ns.filter(n => !ignore(n) && !linked.has(n.rel) && n.fm.generated !== 'true' && !['decision', 'inbox', 'log', 'daily', 'weekly', 'monthly', 'handoff', 'dashboard'].includes(n.fm.type)).map(n => n.rel);
  return { notes: ns.length, broken, duplicates: dup, stale, orphans, possibleSecrets: secrets };
}

// ---------- create ----------
function render(tpl, title, extra = {}) {
  const p = abs(TEMPLATES, `${tpl}.md`);
  if (!fs.existsSync(p)) fail(`No template called "${tpl}".`);
  return read(p).replace(/\{\{date(?::([^}]*))?\}\}/gi, () => day()).replace(/\{\{time\}\}/gi, clock()).replace(/\{\{title\}\}/gi, title)
    .replace(/\{\{project\}\}/gi, extra.project || '');
}
const PERIODIC = { daily: ['Daily Note', () => `02 - Daily Notes/${day()}.md`], weekly: ['Weekly Review', () => `17 - Reviews/Weekly/${isoWeek()}.md`], monthly: ['Monthly Review', () => `17 - Reviews/Monthly/${day().slice(0, 7)}.md`] };
export function create(kind, title) {
  if (PERIODIC[kind]) {
    const [tpl, f] = PERIODIC[kind], r = f();
    if (fs.existsSync(abs(r))) return r;
    return writeNew(r, render(tpl, path.basename(r, '.md')));
  }
  const K = { idea: ['Idea', '10 - Ideas'], meeting: ['Meeting', '12 - Meetings'], decision: ['Decision', '16 - Decisions'], person: ['Person', '11 - People and Contacts'], book: ['Book', '08 - Learning'], learning: ['Learning', '08 - Learning'], research: ['Research', '09 - Knowledge'], technical: ['Technical Documentation', '14 - Reference'], task: ['Task', '01 - Inbox'] }[kind] || fail(`Unknown kind "${kind}".`);
  if (!title) fail('A title is needed.');
  noSecrets(title);
  const n = safeName(title), r = writeNew(`${K[1]}/${kind === 'decision' || kind === 'meeting' ? day() + ' ' : ''}${n}.md`, render(K[0], n));
  audit('create', r); return r;
}
export const PROJECT_NOTES = ['Objectives', 'Architecture', 'Status', 'Technical Documentation', 'Development History', 'Tasks', 'Known Issues', 'Important Conversations', 'Roadmap', 'Lessons Learned'];
export function register(name, dirs = []) {
  const n = safeName(name), folder = `${PROJECTS}/${n}`;
  if (fs.existsSync(abs(folder))) fail(`${folder} already exists.`);
  const taken = new Set(notes({ all: true }).map(x => x.name.toLowerCase()));
  if (taken.has(n.toLowerCase())) fail(`A note called "${n}" already exists; choose another project name.`);
  const y = s => `"${String(s).replace(/\\/g, '/').replace(/"/g, '')}"`;
  writeNew(`${folder}/${n}.md`, `---\ntype: project\nstatus: active\npaths:${dirs.length ? '\n' + dirs.map(d => '  - ' + y(d)).join('\n') : ' []'}\naliases: []\ncreated: ${day()}\nupdated: ${day()}\nfocus: \ndeadline: \nprogress: 0\ncssclasses: [brain-dashboard]\n---\n\n# ${n}\n\n> [!abstract] What this is\n> Describe the project in two sentences.\n\n## Notes\n\n${PROJECT_NOTES.map(x => `- [[${n} - ${x}|${x}]]`).join('\n')}\n\nDecisions are in \`Decisions/\` and session handoffs in \`Handoffs/\`, newest date first.\n\nPart of [[Projects Index]].\n`);
  for (const x of PROJECT_NOTES) writeNew(`${folder}/${n} - ${x}.md`, `---\ntype: project-note\nproject: "[[${n}]]"\nstatus: active\nupdated: ${day()}\n---\n\n# ${n} - ${x}\n\nNothing recorded yet.\n\nPart of [[${n}]].\n`);
  for (const x of ['Decisions', 'Handoffs']) fs.mkdirSync(abs(folder, x), { recursive: true });
  const idx = abs(PROJECTS, 'Projects Index.md');
  if (fs.existsSync(idx)) fs.appendFileSync(idx, `- [[${n}]]\n`);
  audit('register project', `${n} (${dirs.join(', ')})`); return folder;
}
export function handoff(project, text) {
  const pr = findProject(project); if (!text.trim()) fail('The handoff is empty.'); noSecrets(text);
  const cwd = pr.paths.find(p => fs.existsSync(p)), br = cwd ? git(cwd, 'branch', '--show-current') : '';
  const r = writeNew(`${pr.folder}/Handoffs/${stamp()} ${pr.name} handoff.md`, `---\ntype: handoff\nproject: "[[${pr.name}]]"\ncreated: ${day()}\nbranch: ${br || 'unknown'}\n---\n\n${text.trim()}\n\nPart of [[${pr.name}]].\n`);
  fs.writeFileSync(pr.hub, read(pr.hub).replace(/^updated:.*$/m, `updated: ${day()}`));
  audit('handoff', r); return r;
}
export function decision(project, title, text) {
  noSecrets(`${title}\n${text}`);
  const pr = project && project !== '-' ? findProject(project) : null, n = safeName(title);
  const r = writeNew(`${pr ? pr.folder + '/Decisions' : '16 - Decisions'}/${day()} ${n}.md`, `---\ntype: decision\nstatus: accepted\n${pr ? `project: "[[${pr.name}]]"\n` : ''}created: ${day()}\n---\n\n# ${n}\n\n${text.trim()}\n\nPart of [[${pr ? pr.name : 'Decisions Index'}]].\n`);
  audit('decision', r); return r;
}

// ---------- backup ----------
const hash = p => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });
export const backupRoot = () => {
  if (process.env.BRAIN_BACKUP_DIR) return path.resolve(process.env.BRAIN_BACKUP_DIR);
  const cfg = abs(SYS, 'Brain Tools', 'backup-location.txt');
  if (fs.existsSync(cfg) && read(cfg).trim()) return path.resolve(read(cfg).trim());
  return path.join(os.homedir(), 'Markdown Brain Backups');
};
const MAN = 'backup-manifest.json', NAME = /^\d{4}-\d\d-\d\d \d{6}( \d+)?$/;
const oldestFirst = names => [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); // "... 10" comes after "... 2"
export const snapshots = root => fs.existsSync(root) ? oldestFirst(fs.readdirSync(root).filter(n => NAME.test(n) && fs.existsSync(path.join(root, n, MAN)))) : [];
const backupFiles = () => { // the .obsidian settings are included; workspace state and caches are not
  const out = walk(), o = abs('.obsidian');
  const w = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) { if (!['cache', '.cache'].includes(e.name)) w(p); } else if (!/^workspace.*\.json$/.test(e.name)) out.push(p); } };
  if (fs.existsSync(o)) w(o); return out;
};
const manifest = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name, MAN), 'utf8'));
// Notes that were in the last normal backup and whose text is now nowhere in the vault. A moved note isn't lost.
// Comparing with the last backup instead would only work once: by the second night, the loss looks normal.
function lost(root, all, files) {
  const good = [...all].reverse().map(n => manifest(root, n)).find(m => !m.notesLost)?.files || {};
  const now = new Set(Object.values(files)), had = Object.keys(good).filter(f => f.endsWith('.md') && !f.startsWith(INBOX + '/'));
  const gone = had.filter(f => !files[f] && !now.has(good[f]));
  return gone.length >= 5 && gone.length > had.length * 0.2 ? gone.length : 0;
}
// accept: the missing notes were deleted on purpose, so treat the vault as it is now as normal.
export async function backup({ accept = false } = {}) {
  const root = backupRoot();
  if ((root + path.sep).startsWith(VAULT + path.sep)) fail('The backup folder must be outside the vault.');
  fs.mkdirSync(root, { recursive: true });
  const before = snapshots(root), prev = before.at(-1), pm = prev ? manifest(root, prev).files : {};
  const second = stamp(); let name = second; for (let i = 2; fs.existsSync(path.join(root, name)); i++) name = `${second} ${i}`;
  const tmp = path.join(root, `incomplete ${name}`), files = {}; let copied = 0, reused = 0;
  fs.mkdirSync(tmp);
  for (const p of backupFiles()) {
    const r = rel(p), dst = path.join(tmp, ...r.split('/')), h = await hash(p);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    let done = false;
    // An unchanged file is hard-linked to the previous snapshot, so versions cost almost no space.
    if (pm[r] === h) { const old = path.join(root, prev, ...r.split('/')); try { if (await hash(old) === h) { fs.linkSync(old, dst); done = true; reused++; } } catch { /* copy instead */ } }
    if (!done) { fs.copyFileSync(p, dst); if (await hash(dst) !== h) fail(`Copy did not match: ${r} (the file may have changed during the backup; run it again)`); copied++; }
    files[r] = h;
  }
  const gone = accept ? 0 : lost(root, before, files);
  fs.writeFileSync(path.join(tmp, MAN), JSON.stringify({ tool: 'markdown-brain', vault: VAULT, created: new Date().toISOString(), ...(gone && { notesLost: gone }), files }, null, 1));
  fs.renameSync(tmp, path.join(root, name));
  // Old versions are only thinned when the vault looks normal, so a mass deletion can't age out the good copies.
  const removed = gone ? [] : prune(root);
  const warning = gone ? `${gone} notes disappeared since the last normal backup. Old backups are being kept. If you meant to delete them, run: backup --accept` : null;
  audit('backup', `${name}: ${Object.keys(files).length} files, ${copied} copied, ${reused} unchanged, ${removed.length} old versions thinned${gone ? `; WARNING ${gone} notes disappeared since the last normal backup` : ''}`);
  return { snapshot: path.join(root, name), files: Object.keys(files).length, copied, reused, removed, warning };
}
// Keeps everything from 14 days, one a week for 12 weeks, one a month for ever.
export function keepers(names, now = new Date()) {
  const keep = new Set(), wk = new Set(), mo = new Set();
  for (const n of oldestFirst(names).reverse()) {
    const d = new Date(n.slice(0, 10) + 'T12:00:00'), age = (now - d) / 864e5, w = isoWeek(d), m = n.slice(0, 7);
    if (age <= 14) keep.add(n);
    if (age <= 84 && !wk.has(w)) { keep.add(n); wk.add(w); }
    if (!mo.has(m)) { keep.add(n); mo.add(m); }
  }
  return keep;
}
function prune(root) {
  const all = snapshots(root), keep = keepers(all), out = [];
  for (const n of all) if (!keep.has(n)) { fs.rmSync(path.join(root, n), { recursive: true }); out.push(n); }
  return out;
}
export async function verify(which) {
  const root = backupRoot(), n = which || snapshots(root).pop() || fail(`No backups found in ${root}.`);
  const dir = path.join(root, n), m = JSON.parse(fs.readFileSync(path.join(dir, MAN), 'utf8')), bad = [];
  for (const [f, h] of Object.entries(m.files)) { const p = path.join(dir, ...f.split('/')); if (!fs.existsSync(p)) bad.push(`missing: ${f}`); else if (await hash(p) !== h) bad.push(`changed: ${f}`); }
  return { snapshot: n, files: Object.keys(m.files).length, problems: bad, ok: !bad.length };
}
export async function restore(which, dest) {
  if (!dest) fail('Give an empty folder to restore into.');
  const d = path.resolve(dest); if (fs.existsSync(d) && fs.readdirSync(d).length) fail('The restore folder must be empty. Nothing is ever restored over your live vault.');
  const v = await verify(which === 'latest' ? undefined : which); if (!v.ok) fail(`That backup is damaged: ${v.problems.slice(0, 3).join('; ')}`);
  const src = path.join(backupRoot(), v.snapshot), m = JSON.parse(fs.readFileSync(path.join(src, MAN), 'utf8')); let n = 0;
  for (const [f, h] of Object.entries(m.files)) { const p = path.resolve(d, ...f.split('/')); if (!p.startsWith(d + path.sep)) fail(`Not restored: the backup's list puts a file outside the folder: ${f}`); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.copyFileSync(path.join(src, ...f.split('/')), p); if (await hash(p) !== h) fail(`Restored file did not match: ${f}`); n++; }
  return { restored: n, from: v.snapshot, to: d };
}

// ---------- Claude Code hooks: always exit 0, so they can never block a session ----------
const stdin = () => { try { return process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8'); } catch { return ''; } };
function hook(which) {
  try {
    let j = {}; try { j = JSON.parse(stdin() || '{}'); } catch { /* ignore */ }
    const cwd = j.cwd || process.cwd();
    if (which === 'session-start') {
      try { sync(); } catch { /* the briefing matters more */ }
      if (j.source !== 'resume') process.stdout.write(context(cwd) + '\n'); // a resumed session already has it
      const pr = projectFor(cwd); if (pr) appendLog('Session Log', 'Sessions', `- ${day()} ${clock()} | ${pr.name} | started: ${j.source || 'unknown'}`);
    }
    if (which === 'session-end') {
      try { sync(); } catch { /* the next session tries again */ }
      const pr = projectFor(cwd); if (!pr) return;
      appendLog('Session Log', 'Sessions', `- ${day()} ${clock()} | ${pr.name} | branch ${git(cwd, 'branch', '--show-current') || 'none'} | ${git(cwd, 'status', '--porcelain').split('\n').filter(Boolean).length} uncommitted files | ended: ${j.reason || 'unknown'}`);
    }
  } catch (e) { process.stderr.write(`Markdown Brain hook skipped: ${e.message}\n`); }
}

const HELP = `Markdown Brain commands (node brain.mjs <command>)
  context [folder]                 short briefing for the project in that folder
  search <words> [--project X]     find notes
  capture <text>                   save to the Inbox (or pipe the text in)
  inbox                            list Inbox notes with suggestions, as JSON
  file <note> <folder> [--title T] [--type T] [--tags a,b] [--links A,B]   file an Inbox note (better text can be piped in)
  decision <project or -> <title>  record a decision (text piped in)
  handoff <project>                record a session handoff (text piped in)
  sync                             copy new Claude Orchestrator handoffs into the vault
  register <name> [folder ...]     add a project
  new <daily|weekly|monthly|idea|meeting|decision|person|book|learning|research|technical|task> [title]
  check                            broken links, duplicates, stale and unlinked notes, possible secrets
  backup [--accept] | verify [version] | restore <version or latest> <empty folder>
                                   --accept: many notes are missing because you deleted them`;
async function main(argv) {
  const [cmd, ...r] = argv, o = {}, a = [];
  for (let i = 0; i < r.length; i++) r[i] === '--accept' ? (o.accept = true) : /^--[a-z]+$/.test(r[i]) ? (o[r[i].slice(2)] = r[++i]) : a.push(r[i]);
  const csv = s => (s || '').split(',').map(x => x.trim()).filter(Boolean), show = x => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
  switch (cmd) {
    case 'hook': return hook(a[0]);
    case 'context': return show(context(a[0] || process.cwd()));
    case 'search': { const s = search(a.join(' '), { project: o.project }); return show(s.map(x => `${x.rel}\n    ${x.snippet}`).join('\n') || 'No matches.'); }
    case 'capture': return show('Saved: ' + capture(a.join(' ') || stdin()));
    case 'inbox': return show(inbox());
    case 'file': return show(file(a[0], a[1], { title: o.title, type: o.type, tags: csv(o.tags), links: csv(o.links), body: stdin().trim() || undefined }));
    case 'decision': return show('Saved: ' + decision(a[0], a.slice(1).join(' '), stdin()));
    case 'handoff': return show('Saved: ' + handoff(a[0], stdin()));
    case 'register': return show('Registered: ' + register(a[0], a.slice(1)));
    case 'new': return show('Note: ' + create(a[0], a.slice(1).join(' ')));
    case 'check': return show(lint());
    case 'sync': return show(sync().join('\n') || 'Nothing new.');
    case 'backup': {
      // The nightly run also brings the vault up to date first. A problem here never stops the backup.
      try { sync(); } catch (e) { audit('sync problem', e.message); }
      const b = await backup({ accept: o.accept }), v = await verify(path.basename(b.snapshot)); if (!v.ok) process.exitCode = 1; return show({ ...b, verified: v.ok }); }
    case 'verify': { const v = await verify(a[0]); if (!v.ok) process.exitCode = 1; return show(v); }
    case 'restore': return show(await restore(a[0], a[1]));
    default: return show(HELP);
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });

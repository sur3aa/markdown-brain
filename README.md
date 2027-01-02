# Markdown Brain

![A search for printer lights up two notes out of twelve](assets/hero.svg)

[![tests](https://github.com/sur3aa/markdown-brain/actions/workflows/tests.yml/badge.svg)](https://github.com/sur3aa/markdown-brain/actions/workflows/tests.yml)

A command-line tool that searches, files, checks and backs up a folder of Markdown notes, such as an Obsidian vault. It is one Node.js file with no dependencies, and it never uses the network.

## Try it

You need Node.js 20 or newer. The commands work on the current folder, or on the folder named in `BRAIN_VAULT`.

```bash
git clone https://github.com/sur3aa/markdown-brain
cd markdown-brain
node brain.mjs capture "Idea: a checklist for printer tickets"
node brain.mjs search printer
node brain.mjs check
```

## What it does

| Command | Result |
| --- | --- |
| `search <words>` | Finds notes, with title matches first. Works in English and Arabic |
| `capture <text>` | Saves a quick note to the inbox |
| `inbox` and `file` | Suggests a folder for each inbox note, then files it |
| `check` | Lists broken links, likely duplicates, stale notes and possible passwords |
| `backup` | Makes a dated copy and checks every file against its SHA-256 hash |
| `restore` | Restores a checked backup into an empty folder |

Run `node brain.mjs help` for the full list. `new` uses the files in `90 - Templates`, so copy that folder into your own vault.

## How it protects notes

- A new note never replaces an old one. If the name is taken, it adds a number.
- Filing an inbox note keeps an exact copy of the original.
- Text that looks like a password or key is refused. This is pattern matching, so it can miss some.
- A restore never writes over the live notes.
- Old backups are thinned out: everything for 14 days, then one a week for 12 weeks, then one a month. If many notes have suddenly disappeared, nothing is thinned out until they are back, or until you say you meant it with `backup --accept`.

Backups go to `Markdown Brain Backups` in your home folder unless you set `BRAIN_BACKUP_DIR`.

[Design notes](docs/design.md) explain how filing, backups and the password check work, and where they fall short.

## Tests

```bash
npm test
node tools/break-it.mjs
```

The second command puts 20 faults into the tool, one at a time, and checks that the tests notice each one. Both run on Windows and Linux with every push.

## Credits

Made by Malik Nakoa. MIT licence.

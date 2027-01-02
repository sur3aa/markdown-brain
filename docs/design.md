# Design notes

## Search

A word in the title counts for more than one in a heading, and a heading for more than the text. A note that has all the words beats one that repeats a single word many times.

Accents and Arabic marks are taken off both sides before comparing. That was a bug until v0.2.0: a search for "café" or "أحمد" found nothing, even in a note that had the word, because only the search was being cleaned and not the note.

It matches parts of words, so "art" finds "start". For a few thousand of your own notes that's a fair price for needing no index.

## Filing never loses the original

An inbox note is copied to the archive first, byte for byte, and only then removed from the inbox. If the name is taken at the destination, the new note gets a number. Nothing is overwritten.

## Backups

Each backup is a whole folder you can open without this tool. A file that hasn't changed is hard-linked to the last backup, so a second copy takes almost no space.

- **Every copy is checked.** The file is hashed before and after. A backup gets its final name only when everything matched, so a half-finished one is easy to spot.
- **Thinning stops when something looks wrong.** If at least 5 notes, and more than a fifth of them, have vanished since the last normal backup, old backups are kept. Otherwise a mistake could age out the only good copies. A note that was only moved isn't counted.

  Until v0.3.0 each backup was compared with the one before it. So the warning came once. The next night the loss already looked normal, and the good copies started to go. Now it warns every time, until the notes are back or you run `backup --accept`.
- **Restore goes into an empty folder.** Never over the live notes.

Hard links have a cost. Backups that share a file share the same data on disk, so if that spot on the disk goes bad, every one of them is damaged. `verify` tells you, but can't repair it. Keep a second copy on another drive.

## Refusing passwords

It looks for known key formats, and for words like "password" followed by something that looks like one. Titles are checked as well as text, because a title becomes a file name. It misses a password written on its own with no label. Treat it as a reminder, not protection.

## Left out

- **Sync between computers.** Git, Syncthing and Obsidian Sync already do it.
- **Encryption.** Use the computer's own disk encryption.

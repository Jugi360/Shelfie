# Two separate apps live here

- **"Her Shelfie" / "my girlfriend's Shelfie"** = Austeja's app: everything in this folder except `dziugas/`.
- **"My Shelfie"** = Dziugas's app: only the `dziugas/` folder.

Dziugas's rule: they stay completely separate, and work on one must never affect the other.

- Asked to change his: edit only inside `dziugas/`. Before pushing, `git diff --stat` must show nothing outside it.
- Asked to change hers: edit only outside `dziugas/`. Nothing may delete or reset her books, notes, ticks or stats. Ask before pushing anything that touches how her data is saved.
- `dziugas/` reads `data/`, `figs/` and `icons/` from her folder. Don't move them without checking his app.
- If it isn't clear which one he means, ask.

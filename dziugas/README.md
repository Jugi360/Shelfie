# Dziugas's Shelfie 📘

His own app, separate from Austeja's (which is everything in the folder above). Books, pages, stats and notes. Address: `…/Shelfie/dziugas/`

- **Separate code.** Nothing here is loaded by her app, and changing this folder never sends her phone an update.
- **Separate storage.** Database `dz-shelfie`, settings `dz-shelfie-…`, saved files `dz-…`.
- **Looks at hers, never changes it.** The *Austeja* switch at the top shows what she shares. The write lock in `js/cloud.js` (`WRITABLE`) only allows love notes, books he sends her, his notification settings and his own backup.
- It reads two things from the folder above: the LPS / Sonny Angel lists and their pictures (`../data`, `../figs`, `../icons`).
- **"I read till page…"**: the page he stopped on; Shelfie works out the pages from last time (15 then 30 = 15 pages). The first time he can say where he started (6 to 15 = 10, both ends read).
- **Online backup:** needs `supabase.sql` run once. It makes its own table, `his_shelf`. Until then his books live on his phone, plus *Stats → Save a copy to a file*.
- After any change here, bump `VERSION` in this folder's `sw.js`.

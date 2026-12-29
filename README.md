# Shelfie 📚💕

A cosy pastel book app: scan books, track pages, swipe to sort, keep quotes, map your shelves, fill in collections, and get love notes along the way.

It's a **web app (PWA)**. It installs onto an iPhone's Home Screen and runs like a normal app, with no App Store and no fees.

---

## Putting it on her iPhone (free, about 10 minutes)

1. **Make a free GitHub account** at github.com.
2. **Create a new repository**: click **+ → New repository**, name it `shelfie`, set it to **Public**, and click **Create**.
3. **Upload the files**: on the new repo page, click **uploading an existing file**. Drag in *everything inside this folder* (index.html, sw.js, manifest.webmanifest and the css, js, icons and vendor folders), then click **Commit changes**.
4. **Turn on hosting**: go to **Settings → Pages**. Under *Branch*, choose `main` and `/ (root)`, then click **Save**. After a minute the page shows a link like `https://yourname.github.io/shelfie/`.
5. **Install it on her iPhone**: open that link in **Safari**, tap **Share → Add to Home Screen → Add**, then open Shelfie from its pink icon.
   - Do this *before* adding books. The Home Screen app keeps its own library, separate from Safari.

## Updating the app later

1. Change the files (I can do that for you), then upload the changed files to the same GitHub repo.
2. In `sw.js`, bump the version line, e.g. `const VERSION = 'shelfie-v1.0.1';`. This tells phones there's a new version.
3. Next time she opens Shelfie, a little "Shelfie was updated ✨ — Refresh" message appears.

**Her books are never touched by updates.** They're stored on her phone, separately from the app's code.

## Where the data lives

- Books, notes, collections, shelves and photos are saved **on the phone** (IndexedDB). Everything works offline.
- **Backup:** You → *Save a backup copy* makes one file with everything (photos included). *Restore from a backup* brings it back. Until online sync is added, do this now and then.
- **Next step (optional):** add a free Supabase database so the library syncs between phones and is backed up automatically.

## Secret bits (for Dziugas)

- **Love notes:** on the **You** page, tap the little ♥ at the bottom ("made with ♥ by Dziugas") **5 times quickly**. That opens the secret editor, where you can add, edit or delete messages and set how often they appear (default: about 1 in 15 taps). Once sync is on, the slider is on Dziugas's phone: **Random love notes → How often**. It reaches her phone the next time she opens Shelfie.
- **The book deal:** You → *Book reward*. Set how many books earn a gift and who buys it.

## New in 1.9 📚

- **Scan a series:** in the scanner, tap **Scan a series**, then scan the books one after another. They go into the same series, numbered in order, until she taps **Done**. She can name it, or Shelfie guesses the name from the titles (and uses "Book 3" in a title as the number).
- **Finish panel:** drag to fix the order, tap a number to change it, say how many books the whole series has, and mark them all read / not read / want to read in one go.
- **By series:** Library → Books → *By series* groups the books under each series, with empty spots for missing ones. The Collections tab now has separate *Series* and *Sets & boxes* sections.
- Scanning from a series or set's own page adds straight into it. A book already in another set is never moved without asking.

**1.9.2:** when a barcode isn't in the book lists, the "We couldn't find this one" panel has **Search by title**. The scanned barcode is remembered on the book she picks, so scanning that copy again finds it. Searching "title + author" together now puts the right book first.

**Series first (1.9.2):** everything is called a *series* now, and new ones start as a series. *Collection* is only for things like the Penguin Little Black Classics. Series that were saved as "sets" before are switched over once, automatically; the Penguin one stays a collection. To change one: open it → ✎ → Edit.

**1.9.4:** a book changed back to "Not read yet" loses its tick everywhere, and its finish leaves the stats, the pages and the gift-book counter (with Undo). Every number on the You page can be tapped to see what's behind it, and finished books can be edited there: change the date, or say it isn't read.

**1.9.5:** choosing "Read it" for a book she wasn't reading only ticks it off. It no longer counts towards the year, the goal, the months or the gift book. Only finishing a book from Reading now counts (or tapping "I just finished it" in the message that appears). Books ticked off that way before are fixed once, automatically.

**1.9.6:** Dziugas can add books for her. On his phone: **Add books for her** → Scan or Search → Send. Her phone looks them up and adds them when she opens Shelfie (by default into "to sort", so she swipes read / not yet). He can pick one of her series or collections (or name a new one) and one of her shelves: books go in scan order. Books she already has aren't added twice, they're only put in the series or on the shelf. They travel as `love` rows with `sort = 9000`, so there is no database change; at most about 250 books an hour.

**1.9.7:** his list says when she already has the books and why Send needs a series or shelf, the choices sit above the list, and the list can be put in order (hold and drag, A to Z, or flip).

**1.9.8:** only tracked reading counts. A finished book is in the yearly count, months, goal, gift book and pages only if pages were added while reading it (or she typed her way to the last page). Tapping Finished with no pages, ticking "Read it", typing a finish date or correcting the page in Edit details never counts. Finishes with no pages behind them were taken out once, automatically. One finish can be switched on or off by hand: You → books finished → pencil. Goals are per year (`settings.goals`); 2027 is 50 books.

## New in 1.8 ✨

- **Instant pictures:** every LPS and Sonny Angel picture now ships inside Shelfie (about 11 MB) and is saved on the phone the first time she opens the app on Wi-Fi. After that nothing waits on the internet. You → *LPS & Sonny Angel pictures* shows the progress (or saves them right away).
- **Smoother adding:** no more freeze or flicker when ticking a figure; the "Amazing ✨" card pops straight in, the button works instantly, and the confetti is a small sprinkle (a bigger one only when a series is finished).
- **LPS Series 1 and 2** (139 more pets).
- **Sonny Angel secrets and Robby Angels** (141 of them across 75 series) in their own "Secrets & Robby Angels" row on each series page. They're bonus finds, so they don't count towards finishing a series.
- **Minus at 1 removes** the figure (with Undo). The tick button is now **Select**, with a **Select all** button for a whole series (also with Undo).
- Her ticks are untouched: every existing figure kept its ID.

## New in 1.7 💗

- **The anniversary welcome:** a little film ("Hi Austeja… happy anniversary, my love"), then "Welcome to Shelfie — made by the one and only Dziugas", then a tour. It plays **once**.
  - To arm it: on her phone, go to **You**, tap the ♥ at the bottom **5 times**, scroll to **Developer** → **Reset to welcome**. Shelfie asks you to close it; the next time it's opened, the film plays.
  - **Preview the welcome now** plays it without using up the "once".
- **Collections switcher:** tap the title (My Shelf ▾) or the little Books / LPS / Sonny Angels bubbles. Shelfie always opens on Books.
- **LPS (Generation 7, Series 3–6, 427 pets)** and **Sonny Angels (116 series, 734 angels)**: series pages with grey "still to find" pets, Animals / Characters view, favourites (the ♥ on any pet she has), wishlist, search by name or number, quick "Tick" mode for a whole box, duplicates counter, confetti and series progress.
- **Scanning a figure:** the camera compares the photo with every figure **on the phone** (free, no account). The first scan downloads the figure finder once (about 9 MB) — do it on Wi-Fi. LPS can also be found by the number on the collector card.
- **Face-out shelves:** a shelf can have covers facing out, books standing behind each other (tap the shelf to peek) and whole sets standing spine-out in between.
- **His phone:** Dziugas sees her LPS and Sonny Angels (read only) under "Her little collections", including her favourites and her figure wishlist as gift ideas. This follows her "Collections" sharing switch.
- Love notes only pop up on the books side, never in LPS / Sonny Angels.

Picture credits: LPS pictures from the LPS Merch database (lpsmerch.com); Sonny Angel pictures from the official Sonny Angel website. Used privately for this gift.

## What's inside

| Feature | Where |
|---|---|
| Barcode scanner with a pink frame and laser line, non-stop mode, type an ISBN, search by title, add by hand | centre Scan button |
| Reading now (numbered and drag to reorder), page updates (±10 / ±1 / slider), Up next queue, "Pick my next book" | Home |
| Swipe to sort (right = read, left = not yet, up = want), with undo | Home → "books to sort" |
| Shelves: Read, Favourites, Read again, Want to read, Didn't like, Not again, Give away, Wishlist | Home / Library |
| Pastel cards tinted from each real cover; black, white and grey covers get the house pink | everywhere |
| Collections and series with the tile tracker (tiles fill in when read, confetti when a set is complete, numbered pastel tiles for identical covers) | Library → Collections |
| Rooms → bookcases → shelves, scanning a shelf left to right, guided shelf photo (guide lines, level, blur check), "Find this book" zoom-and-glow | Library → Places |
| Notes: quotes, thoughts, page photos with "read the text" (OCR) | Notes / each book |
| Stars (with halves), short reviews, finish celebration, reward card | each book |
| Stats: yearly goal ring, streaks, reading calendar, books per month, favourite authors, "My year in books" share card | You |
| Haptics (light taps on iPhone iOS 18+, real vibration on Android), little sounds, love notes | everywhere |

## Honest limits

- **Haptics on iPhone** are a light system tick (Apple blocks stronger vibration for web apps). A future App Store version could do more.
- **Reading text from photos** downloads a free OCR engine the first time, so it needs internet once. It reads printed text well; handwriting is hit and miss (the photo is always kept).
- **Camera permission:** iPhone may ask again now and then for Home Screen apps. That's normal.
- **Book look-ups** use the free Google Books and Open Library databases. A few rare books won't be found, and "Add it yourself" covers those.

## Files

```
index.html              the page
manifest.webmanifest    app name, icon and colours for the Home Screen
sw.js                   offline support and updates
css/app.css             all the styling (pastel theme, animations)
js/app.js               screens, navigation and transitions
js/store.js             all the data and saving
js/scanner.js           camera, barcode scanning, shelf photos
js/series.js            scanning a series: name guessing, start and finish panels
js/sheets.js            all the slide-up panels
js/views/*.js           each screen
js/feel.js              haptics, sounds, confetti, love notes
js/love-notes.js        the default love notes
vendor/zxing.min.js     barcode reading library (Apache-2.0)
```

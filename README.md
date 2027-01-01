# Octavo

A personal reading room. Octavo takes PDF, EPUB, Word (.docx), web pages and plain text, and sets them as comfortable
book pages on a phone, a tablet or a computer. The original is always one tap away, also side by side with the text that
was read from it.

## Starting it

* **As a private page on claude.ai.** Nothing to install. The library lives in the browser and, if you leave the switch
  on, in your own private account storage, so the same books open on the phone and on the computer.
* **On a server of your own.** `node tools/standalone.mjs` puts a finished copy into `dist/octavo` (add
  `--zip octavo.zip` for an archive). Any web server that hands out files will do; over https it can be installed on the
  home screen and works without a connection. `standalone/READ ME.txt` says how.
* **For working on it.** `node tests/tools/serve.mjs 8080`, then open http://localhost:8080. There is no build step:
  what stands in `js/` and `css/` is what runs.

## What it does

* **Import.** Several files at once, by choosing or dropping them, or a text pasted in. The original is stored first and
  read second, so a file that cannot be read is never lost. The same file added twice is recognised.
* **Comfortable reading.** One continuous scroll or turned pages, one page or two facing ones. Headings, paragraphs,
  quotations, verse, lists, tables, pictures, footnotes, page numbers of the printed original, italics, bold, small
  capitals and bibliographies survive. Notes open where their number stands.
* **The original.** PDF pages as printed, EPUB with its own design, Word pages, web pages, plain text; alone or beside
  the reading page, both keeping step. Marks appear on both sides.
* **Type and page.** Fifteen text typefaces, with companions for titles, Arabic, Persian and Hebrew, and your own font
  files; size, weight, line height, letter and paragraph spacing, alignment, width, margins, indents, headings,
  quotations, drop capitals, ornaments, paper, colours, borders. Six presets (Academic, Philosophy, Literature, Research
  papers, Casual, Everyday) and as many of your own as you like.
* **Six rooms.** The Old Library, The Literary Journal, The Renaissance, The Academic Study, The Modern Reader and The
  Midnight Reader. The reading page is chosen independently of the room, and any combination can be saved.
* **Tools.** Highlights in five colours, notes, tags, bookmarks, search in a book and in all notes, contents, chapter
  navigation, places kept automatically, a notebook of everything marked, a reading log with an optional daily goal,
  collections within collections, tags, favourites, covers.
* **Safekeeping.** Everything is saved as it happens. Removed books can be brought back for 30 days. A backup is an
  ordinary zip with your original files in it, and can be saved from Preferences at any time.

## What it cannot do

* **Scanned pages without a text layer** contain no letters, only a picture of them. Octavo has no text recognition; such
  pages are shown as pictures and marked. Run them through a text recognition program first, and they reflow.
* **The reading order of a PDF is inferred**, because the file does not say it. Articles and books, in one column or two,
  come out well; magazine pages with floating boxes may not. Doubtful pages are named when the book is opened, and
  tables, formulas and drawings are shown as cut-outs of the original page instead of being guessed at.
* **Copy-protected e-books** cannot be opened, and old `.doc` files have to be saved as `.docx` first.
* **Browsers may clear their storage**, phones especially when space is short. That is what the account copy and the
  backups are for.
* Inside claude.ai the page needs a connection to open and may not keep the screen on; the copy on your own server
  opens without a connection and may.
* The Word view shows the pages closely but not to the hair: line breaks can differ from Word's own.

## Finding one's way in the files

`docs/ARCHITECTURE.md` explains how it is built and why. In short: `js/import` turns files into one document model,
`js/reader` shows it, `js/store` keeps it, `js/ui` is everything around the page, `css` is one sheet per concern,
`library` holds six pieces that can be borrowed to try things out, `tools` made the fonts, papers and ornaments.

## Tests

    node --test 'tests/unit/*.test.mjs'          PDF extraction against texts whose true structure is known
    node --test tests/e2e/import.test.mjs        one document of every kind: nothing may be lost
    node --test tests/e2e/reading.test.mjs       reading with fingers on a phone, keyboard and mouse on a computer
    node --test tests/e2e/pages.test.mjs         turned pages hold the whole book once, in order, completely drawn
    node --test tests/e2e/flow.test.mjs          the long scroll: no jumps, the place survives every change
    node --test tests/e2e/original.test.mjs      the original beside the text, marks on both, hostile files
    node --test tests/e2e/fingers.test.mjs       pinching and double taps in the original
    node --test tests/e2e/store.test.mjs         saving, undoing, reloading, interrupted imports, two tabs
    node --test tests/e2e/again.test.mjs         books read again after an update: place, notes, failures
    node --test tests/e2e/sync.test.mjs          two devices and one account; backups
    node --test tests/e2e/fonts.test.mjs         one's own typefaces
    node --test tests/e2e/standalone.test.mjs    the copy for a server of one's own, without a connection
    node tests/e2e/sweep.mjs phone home,library  presses every control in turn and reports errors and stray values
    node tests/e2e/sweep.mjs desktop walk:7      the same in random order; the number makes it repeatable

The tests in `tests/e2e` need Playwright with Chromium; they look for it in `/opt/node-tools`, change that line in
`tests/tools/app.mjs` if yours is elsewhere. The other browsers have not been tested automatically.

## Licences

The libraries in `vendor/` (PDF.js, docx-preview, DOMPurify, Preact, Signals, HTM, fflate) and the typefaces in `fonts/`
are free; the notices stand in `vendor/LICENSES.txt` and `fonts/LICENSES.txt`. The six pieces in `library/` (web pages
under the name .txt, so that no server alters them) are in the public domain and come from Standard Ebooks.

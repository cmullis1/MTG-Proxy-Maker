# MTG Proxy Maker

Print Magic: The Gathering proxy cards from your browser. Paste a decklist, and the app pulls each card's image from [Scryfall](https://scryfall.com) and lays the cards out at real card size, nine to a sheet, ready to print and cut.

**Try it:** [cmullis1.github.io/MTG-Proxy-Maker](https://cmullis1.github.io/MTG-Proxy-Maker/) (nothing to install).

![A sheet of nine cards with the Deck panel open beside it](screenshots/deck.jpg)

## What it does

- **Decklists in, printable sheets out.** Paste a list like `4 Lightning Bolt`, or an Arena or Moxfield export with set codes for exact printings. The cards fill as many pages as they need.
- **Moxfield links.** Paste a public Moxfield deck link into the search box and the deck comes in with its exact printings: a deck you have not started on takes it straight away, and otherwise you choose to make a new deck from it or add it to the one you have open. A link or a list in the Paste decklist dialog asks the same question, with the same exception for a deck you have not started on. A Moxfield deck keeps its own name; a new deck from a list takes its marked commander's name. Basic lands follow the dialog's **Don't print basic lands** setting. This needs a small relay that asks Moxfield for the deck (see [relay/README.md](relay/README.md)), and once the relay is deployed it works only from the two origins the relay allows: the GitHub Pages site and `http://localhost:20969`. From a downloaded copy opened from a file, or served from any other address, paste the decklist text instead.
- **Real card size.** Cards print at 2.475" x 3.465" by default (99% of a standard 2.5" x 3.5" card, and adjustable), on Letter or A4 paper. **Print preview** shows every page as it will come out, with a line saying what will print; **Exit print preview** goes back to the sheets.
- **Pictures load page by page.** The page on show loads first, then the pages around it, a few at a time, so a card further down may wait its turn. A Scryfall card that the app has not kept yet appears as a quick preview and sharpens to its full picture. One it has kept, which is the most recent 1,200 pictures (about 600 cards, since a card seen as a preview and a full picture is two), opens straight to its full picture; an older one loads again. An upload, or a picture from another website, just loads, with no preview. On a computer, Print waits for the full pictures, because they are what prints; on a phone or tablet it builds a PDF from them.
- **Deck panel.** One row per card with its count: add or remove copies, pick a different printing's art for each copy, and add the tokens and emblems your cards make.
- **Print options.** Gaps between cards, bleed (a border of the card's own colour so slightly-off cuts don't show white), three styles of cut lines, and printer fine-tuning for printers that don't print exactly where they should. Choices that would put cards too close to the paper's edge are greyed out.
- **Double-sided printing.** A card back (the default one or your own) behind each card, lined up for a long-edge flip. Double-faced cards can print their back face on the reverse instead.
- **Collection.** Every change saves as you make it. The **Collection** tab on the left edge lists your decks: click one to open it, start a **New deck**, or **Import** one from a `.mtgproxy` file. Each deck's menu has **Rename**, **Change picture**, **History** (every change, with **Rewind** to go back to any of them), **Make a copy** and **Delete**. Delete asks first, saying how many cards and History steps go with the deck, and it can't be undone. Decks are stored in this browser only, so clearing the site's data removes them.
- **Save and share.** Export a deck as a `.mtgproxy` file named for it (with or without the images inside), or export a print-ready PDF.
- **Works offline.** It installs as an app in Chrome and Edge, and cards you have fetched before keep working without a connection.
- **Phones and tablets.** On a narrow screen the controls fold into a **More** menu and the Deck panel slides over the sheet. Tap a card for a bar with Art, Copy, Move, Image and Delete. **Print** builds a PDF and hands it to the share sheet, so you can send it to your printer's own app at true size.
- **Light and dark themes.**

![The Print settings dialog: paper, gap, bleed, cut lines, double-sided printing and card back](screenshots/print-settings.png)

## How it works

The app is one HTML file (about 10,000 lines of HTML, CSS and JavaScript) with no framework and no build step. The only library is [jsPDF](https://github.com/parallax/jsPDF), kept in `vendor/` with its license and checksum and loaded only when you export a PDF.

- **One layout calculator.** `computeLayout()` works out every box on a sheet in inches from the page's top-left corner: each card's trim box and bleed box, the cut lines, and where each card's back lands. The screen, the browser's print output and the PDF export all draw from it, so they can't disagree. The grid is centred on the page and the printer offsets move it from there. Back pages mirror the fronts around the page centre for a long-edge flip, keep the horizontal printer offset (the printer shifts both sides the same way) and then add the back offset. The same function says in plain words why a combination doesn't fit the page, which is what greys out unsafe choices in Print settings.
- **Printing at exact size.** The page size goes into an `@page` rule with no margin, and every box is placed in inches. Chrome rounds plain boxes to whole CSS pixels when it prints but leaves transforms alone, so the horizontal offset and the centring of each cut mark on its cut line are applied as transforms.
- **Scryfall lookups.** A pasted decklist is resolved through Scryfall's `/cards/collection` endpoint, 75 cards per request. Each line is tried at its most specific first (set and collector number, then set, then name alone), and only the misses go on to the next round. A collector number that turns out to be a different card is rejected rather than printed. Every API call goes through one queue that keeps to Scryfall's published limits (2 requests a second for search, named, random and collection, 10 a second for everything else, each with a 10% margin), and a 429 response pauses all requests for at least 30 seconds, or longer if `Retry-After` asks.
- **Bleed colour.** The bleed around a card is filled with that card's own border colour. It is sampled on a canvas from a thin band just inside each edge of the image: colours are grouped into 16 levels per channel, transparent pixels at the rounded corners are skipped, and the average of the most common group wins.
- **Placement.** All pages form one run of positions in reading order. Inserting a card moves the cards after it forward one cell, up to the next empty cell (adding a page if there is none), and removing one moves them back, so changing a card's print count never overwrites a card.
- **Storage and offline use.** Each deck is saved in IndexedDB as a series of revisions (its History), with uploaded images in IndexedDB too (in memory in private browsing). Tabs open on the same deck keep each other up to date. A service worker caches the app itself network-first, so a new release shows up on the next visit; Scryfall API replies network-first with the cached copy as an offline fallback; and card images cache-first, because Scryfall's image URLs are versioned and never go stale. The API and image caches drop their oldest entries past a set count.
- **PDF export.** jsPDF writes pages at the exact paper size in points, from the same calculator. With bleed on, each card's bleed box is filled with its border colour first; the image is then clipped to the trim box (with rounded corners when there is no bleed). JPEGs go in as they are, with no re-encoding; other images are drawn over their bleed colour (or white, without bleed) and encoded as JPEG, or kept as PNG in the "Original PNG" mode. Each distinct image is embedded once and reused.

**Testing.** The tests are kept out of this repository. The in-browser test files cover decklist parsing, layout, placement, the Deck panel, tokens, double-sided printing, PDF export and the Scryfall rate limits. A print harness drives headless Chrome over the DevTools protocol, builds known layouts in the app and saves Chrome's real print output with `Page.printToPDF`; a Python script (PyMuPDF) then renders each page and compares it pixel by pixel with reference prints, so any unintended change to what prints is caught. Further checks measure where each card's edges actually land in the printed PDF against the calculator's boxes, and check the exported PDF's image positions, bleed colours and cut lines.

## How to run it

Use the [live version](https://cmullis1.github.io/MTG-Proxy-Maker/), or run it yourself:

1. Download this repository.
2. Open `MTG Proxy Maker.html` in any modern browser (Chrome, Edge, Firefox, Safari). Keep `card-back.jpg` and the `vendor/` folder next to it.
3. Search for a card by name, or click **Deck** and then **Paste decklist…**. What the search box says (a card added, a card not found, a Moxfield deck coming in) shows just under the search box, and a card or deck added from it offers **Undo** there when the add finishes cleanly (an add that only partly went in, or that finished after other changes were made to the deck, says so without Undo). In the compact layout (a phone, a tablet held upright, or any narrow window) it shows on the bottom strip instead, as every other message does.
4. Arrange the cards, then click **Print** (or press `P`). A **Ready to print** check shows what is about to print (paper, pages, bleed, cut lines, one or two sides) and reminds you to choose 100% (Actual size), not "Fit to page", in the print dialog (with double-sided printing on it adds "Choose two-sided printing, flip on the long edge"). Tick **Don't show this again** in it, or use **Check before printing** in Print settings, to turn the check off or back on. `Ctrl+P` (`Cmd+P` on a Mac) skips the check. On a computer, Print, `P` and `Ctrl+P` all wait for card pictures that are still loading (the message "Loading card pictures… 8 of 9" has a **Cancel** button), and open the print dialog once every picture is in; with double-sided printing on, that includes the back images. If a card's picture can't be loaded they ask before printing: **Print anyway** prints that card as it shows now (its quick preview, if that is all that loaded), or **Cancel**. A preview prints only that way. On a phone or tablet, **Print** and `P` build a PDF from the full pictures to share or save instead and do not wait here, while `Ctrl+P` and `Cmd+P` still wait. Printing from the browser's own menu does not wait, so let the pictures finish first. The check is for a computer; on a phone or tablet **Print** goes to the PDF share sheet instead, which shows the same summary line and reminders. The Export dialog's PDF option and the message after saving a PDF carry the same reminders. Someone who ticked **Don't show this again** doesn't see the check, so doesn't see the flip line there; the Double-sided printing steps below still apply.

There is no build step and no server to run. Opened straight from a file, everything works except that the PDF export can't read the default card back: upload your own card back in Print settings, or serve the folder (for example `python -m http.server`) and open it from there.

### Deck panel

Click **Deck** in the header to show a side panel with one row per card. Each card has two numbers: how many are in the deck, and how many print (the copies on the sheets). They are separate, so a card can be in the deck at 0 print, and the print count can go above the deck count.

- **Paste decklist…** (the button that adds them is **Add cards**): a public Moxfield deck link, or one card per line (for example `4 Lightning Bolt`). Add a set code like `[M11]` or `(M11)`, or paste an Arena or Moxfield export such as `1 Sol Ring (CMR) 472` for that exact printing. Lines starting with `//` or `#` are comments, except a heading such as `Commander`, `Companion`, `Sideboard` or `Maybeboard`: Commander and Companion mark the cards under them, and Sideboard and Maybeboard lines are left out. The two **Don't print** boxes follow the deck's two Ignore settings (**Ignore basics** and **Ignore snow-covered basics**), which start on: with them on, basic lands and Snow-Covered basics (Snow-Covered Wastes too) stay in the deck but print none of them (their print count stays at 0 until you raise it).
- **Print counts**: **Shift+click** a row prints one more copy, right after the card's last copy, and **Shift+right-click** one fewer, down to 0. On a touch screen each row has a **-** and a **+** for this instead. The cards after it move over to make room or close the gap, as far as the next empty cell. **Sheets** in the panel's toolbar has **Add all**, which puts every card in the deck on the sheets at its deck count (the basic lands an Ignore switch leaves out stay off, and pictures that are not deck cards stay where they are), and **Clear all sheets**, which takes every picture off, tokens and card backs too, while the deck keeps its list (with Sync on it asks first whether to clear the deck too). Both can be undone. Its **Ignore basics** and **Ignore snow-covered basics** switches are the same two settings as the boxes in Paste decklist, and the menu's three switches are saved with each deck. **Sync** keeps the deck and the sheets in step, card by card (matched by name). Take a copy off the sheets (Delete, Clear cell, dragging it off, clearing or removing a page) and that card's deck count goes down by one, and the card leaves the deck at 0. Add a copy (duplicate, paste, Shift+click) and it goes up by one. Change a count in a card's menu, or add or remove cards in the deck, and the same number of copies goes on or off the sheets. Moving cards around changes nothing, and tokens, card backs and pictures whose name is not in the deck are never added to the deck. Switching Sync on when the two differ asks whether the sheets should match the deck, the deck should match the sheets, or both should stay as they are and only follow changes from now on. With Sync on, **Clear all sheets** asks whether to clear the deck too. With Sync on, an Ignore switch acts at once: switching it on takes those lands off the sheets, and switching it off puts the deck's copies on. Each synced change has a single **Undo** that puts back both the deck and the sheets. **Sort** orders the list (and, with **Sheets follow this order**, the sheets).
- **Hover and click**: hovering a row outlines its copies on the page; clicking a row, or pressing Enter on it, turns to its first copy and rings it for a moment. In the panel, the up and down arrows move between rows and Home/End jump to the first or last row.
- **Card menu**: right-click a row (tap it on a touch screen, or press the Menu key or Shift+F10) for the card's menu: how many print and how many are in the deck, each with arrows that change it at once, **Choose a printing...**, and **Make commander** for a card that can be one. **Choose a printing...** picks the art for each copy of a card, or one printing for all copies; right-clicking a card on the page and choosing **Change printing...** starts on that copy. Changes apply when you click **Done**; back faces placed as separate cards switch to the new art too.
- **Add tokens…**: lists the tokens and emblems your cards make, with a quantity for each; press Enter in a quantity field to add.

The panel never prints, and print preview hides it.

### Keyboard shortcuts

| Key | Action |
|-----|--------|
| **Arrow keys** | Move focus between cells |
| **1-9** | Jump to a specific cell |
| **C** | Copy focused cell (internal clipboard) |
| **X** | Cut focused cell (internal clipboard) |
| **V** | Paste into focused cell |
| **D + Drag** | Duplicate card to target cell |
| **Alt + Arrows** | Reorder (swap) focused cell |
| **Delete / Backspace** | Clear focused cell |
| **Ctrl/⌘ + C** | Copy cell image to system clipboard |
| **Ctrl/⌘ + V** | Paste image from system clipboard |
| **Ctrl/⌘ + Delete** | Clear current page |
| **Ctrl/⌘ + Shift + Delete** | Clear all pages |
| **Shift + Delete** | Remove current page |
| **N** | Add a new page |
| **[ / ]** | Previous / next page |
| **Ctrl/⌘ + ← / →** | Previous / next page |
| **Home / End** | First / last page |
| **P** | Print all pages |
| **G** | Toggle guides |
| **M** | Toggle cut lines |
| **? / H / F1** | Open help dialog |
| **Esc** | Cancel cut/copy or close any open dialog |

### Print settings and calibration

Click the sliders icon in the header (or **Print settings** in the **More** menu on a phone) to choose:

- **Paper**: Letter or A4
- **Gap between cards**: 0 to 3 mm
- **Bleed**: 0 to 3 mm of border colour around each card, so slightly-off cuts don't show white
- **Cut lines**: None, Ticks (short marks in the margin, the default), Full lines (for trimmers) or Corners (needs a gap)
- **Double-sided printing**: a back page after each page (see below)
- **Card back**: the default image, or **Upload...** your own; **Use default** goes back to the default

Paper, gap and bleed choices that would put the cards within 4 mm of the edge (where most printers can't print) are greyed out; hover over one to see why.

Beside the settings, two previews follow your choices as you make them, before you save: the whole page, and a close-up of the top edge of two cards, drawn at 10 px per millimetre so a 1, 2 or 3 mm gap, the bleed colour and the cut-line style can be seen.

Nothing changes until you click **Save**. If you have changed something, **Close**, Esc or a click outside the dialog asks whether to save, discard or keep editing; with nothing changed it just closes. **Reset** returns gap, bleed, cut lines, printer offsets, card size and back offsets to their defaults. Cut lines are one saved setting: the Sheet menu's **Cut lines** switch and **M** turn them on in the last style you used, or off (None). What you see on the sheets, in the print, in the PDF and in the Print settings preview all follow it.

If prints come out clipped or misaligned, open **Printer fine-tuning** in the same dialog:

1. Adjust the vertical or horizontal offset (the cards are centred on the page; offsets move them), or the card size.
2. Leave **Keep 2.5x3.5 ratio** on to keep the card's shape.
3. Choose **Cover** (fills the cell, may crop edges) or **Contain** (fits inside, may leave margins).
4. With double-sided printing, use **Back offset X / Y** to line the backs up with the fronts.

### Double-sided printing

1. Turn on **Double-sided printing** in Print settings and click **Save**.
2. On a computer, print with the app's **Print** button (or `P`) or with Ctrl+P (Cmd+P on a Mac): any of them waits for the card pictures and back images that are still loading (with a **Cancel** button), and asks first about any picture that can't be loaded. Ctrl+P skips the **Ready to print** check; the button shows it unless you turned it off. On a phone or tablet the **Print** button builds a PDF of the fronts and backs to share or save instead.
3. In the print dialog, choose two-sided printing and flip on the **long edge**.
4. If the backs sit off the fronts, adjust **Back offset X / Y** under Printer fine-tuning.

**Double-faced cards:** when you turn double-sided printing on with double-faced cards in the layout, the app asks whether to print their back faces on the reverse instead of the card back. If you say yes and the back faces are also placed as separate cards, it offers to remove those so they don't print twice.

### Export and import

**File > Export...** opens the Export deck dialog.

- **Export > Full export**: saves the layout and every card image in a `.mtgproxy` file. Larger, and works fully offline.
- **Export > Lightweight**: saves the layout and Scryfall links only. Small, and the images are fetched again on import.
- **Export > PDF (ready to print)**: a PDF at the exact page size, with back pages when double-sided printing is on. Choose **High-quality JPEG** (smaller file) or **Original PNG** (exact pixels, larger file). Print it at **Actual size / 100%**, not "Fit to page"; with double-sided printing on, also choose two-sided printing and flip on the long edge.
- **File > Import deck file**: open a `.mtgproxy` file as a new deck in the Collection; the deck you had open stays as it is. If the file's print settings differ from yours, you're asked whether to **Keep mine** or **Use the file's**. The Collection's **Import** does the same without the print settings question.

### Browser support

Works in all modern browsers. A few features depend on the browser:

- **System clipboard** (Ctrl+C/V for images) needs the browser's image Clipboard API. Where it is blocked, use **File > Add images** or drag image files onto the page.
- **Installing as an app** works in Chromium-based browsers (Chrome, Edge).
- **Image storage** uses IndexedDB and falls back to memory in private browsing.

Card data and images come from the [Scryfall API](https://scryfall.com/docs/api). Searching for new cards needs an internet connection; cards you have fetched before are cached. The app keeps to Scryfall's published rate limits.

Built with Claude Code.

## License

MIT, see [LICENSE](LICENSE). jsPDF is MIT licensed, see [vendor/LICENSE-jspdf.txt](vendor/LICENSE-jspdf.txt).

Card images and data are provided by Scryfall. Magic: The Gathering and its card images are the property of Wizards of the Coast. This project is not affiliated with or endorsed by Wizards of the Coast or Scryfall. Proxies are for personal playtesting and are not for sale.

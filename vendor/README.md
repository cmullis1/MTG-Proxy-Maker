# Vendored libraries

| File | Library | Version | Source | SHA-256 | Size |
|---|---|---|---|---|---|
| `jspdf.umd.min.js` | jsPDF (MIT, see `LICENSE-jspdf.txt`) | 4.2.1 | https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js | `e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54` | 420165 bytes |
| `tesseract/` (4 files, see `tesseract/README.md`) | tesseract.js, tesseract.js-core and the English LSTM model (Apache-2.0, see the `LICENSE-*.txt` files there) | 5.1.1 / 5.1.1 / 4.0.0_best_int | npm packages `tesseract.js`, `tesseract.js-core`, `@tesseract.js-data/eng` | checksums in `tesseract/README.md` | about 7 MB |
| `mana/` (40 SVGs, see `mana/README.md`) | Mana by Andrew Gioia (glyphs SIL OFL 1.1; symbol images copyright Wizards of the Coast) | 1.18.0 | npm package `mana-font`, folder `svg/` | tarball checksum in `mana/README.md` | 50702 bytes |

Licence: https://raw.githubusercontent.com/parallax/jsPDF/v4.2.1/LICENSE (saved as `LICENSE-jspdf.txt`).

Loaded on demand by the PDF export (Export → PDF). Precached by `service-worker.js` for offline use.

Text recognition (`tesseract/`) is loaded on demand when an uploaded picture needs its card name read, and kept by the service worker after first use (not precached).

Mana symbols (`mana/`) are built into the app as an inline SVG sprite; the files here are the source they were taken from.

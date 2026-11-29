# Text recognition library (tesseract.js)

Reads the card name off the picture of an uploaded card. Loaded on demand by the app the first time a
picture needs reading (`loadRecognizer` in `MTG Proxy Maker.html`), never at page load. Everything runs in
the browser; no picture leaves the device. The service worker keeps these files after first use
(`service-worker.js`, cache `mtg-proxy-ocr-v1`); they are not in the precached shell.

| File | From | Version | SHA-256 | Size |
|---|---|---|---|---|
| `tesseract.min.js` | npm `tesseract.js`, `dist/tesseract.min.js` | 5.1.1 | `a8e29918d098b2b06e1012bdaeffb4aec0445c5d5654709023e0bd1f442a80e8` | 66695 bytes |
| `worker.min.js` | npm `tesseract.js`, `dist/worker.min.js` | 5.1.1 | `aca1229639fc9907d86f96e825955a2b7c5716d17f3bc3acd71f9c7ab66181fc` | 123724 bytes |
| `tesseract-core-simd-lstm.wasm.js` | npm `tesseract.js-core`, same name | 5.1.1 | `ce20eda9533cbed1e6c2b4276fbae1e0adc61b6754b5513084be601787b457cf` | 3938657 bytes |
| `eng.traineddata.gz` | npm `@tesseract.js-data/eng`, `4.0.0_best_int/eng.traineddata.gz` | 1.0.0 (model `4.0.0_best_int`) | `45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91` | 2952873 bytes |

The English model is shipped gzipped, exactly as the npm package has it (tesseract.js asks for
`eng.traineddata.gz` by default). Unzipped it is 5199098 bytes with SHA-256
`5dc5d8d640a212c9d6184921ba103b186f50e0fed9ee716c53e6b312b400d747`; that is the file the accuracy harness in
`.claude/tests/ocr/` was measured with.

Only the SIMD, LSTM-only core is shipped (every current browser has WebAssembly SIMD). A browser without it
fails to load the core; the app then says so once and leaves the pictures unnamed.

Licences (all Apache-2.0): `LICENSE-tesseract.js.txt`, `LICENSE-tesseract.js-core.txt`. The language model is
Tesseract's `tessdata_best`, also Apache-2.0. `LICENSE-bundled-notices.txt` is the notice file that ships with
`worker.min.js` for the small libraries bundled into it.

To check a file: `sha256sum <file>` and compare with the table. To update: install the new versions with
npm, copy the same four files, update this table, `vendor/README.md` and the cache name `OCR_CACHE` in
`service-worker.js` (a new name drops the old copy), and rerun `.claude/tests/tests-ocr.js`.

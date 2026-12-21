# FoldPDF

Compress and edit PDFs in a browser. Try the built-in two-page travel journal to see the effects of the three compression presets, then replace a heading in the result and download a copy.

## Run the included build

Serve the contents of `dist/` with a static HTTP server. For example, from the project root run

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the local app](http://127.0.0.1:8080/) in a current browser with WebAssembly, HTML dialogs, ES modules, and Canvas support. Opening the HTML file directly from disk can block modules. The build contains its own fonts, scripts and WebAssembly binary. No accounts, third-party runtime calls, storage service, or API keys are required by the application.

## Using FoldPDF

1. Choose **Compress PDF** and select a file or **Try a sample PDF**.
2. Pick a level. Light favors detail, Balanced works well for sharing, and Strong sacrifices more image quality. Tap **Compress PDF** to show the new size and preview. If the output would grow, FoldPDF keeps the input bytes.
3. Download a copy or choose **Edit this PDF**. Switching to the editor from a successful compression uses the smaller version. Undo can recover the earlier version while it is in history.
4. In **Edit PDF**, choose an outlined text run to replace its content. Clear the field to remove that run. Use **Add text** to insert a new line at the point you click. Check the fit and download.
5. Use **Highlight** or **Draw** for vector marks. On phones, drag in the gray margins to scroll in these modes. The percentage button resets the preview to fit the width. Use the page controls to rotate or remove the selected page.

## How it works

- `src/app.js` handles browser state, file reads, editing tools, in-memory history, and downloads. Local files are read with the File API. The app requests the bundled WebAssembly engine from the same origin.
- `src/engine.js` wraps PDFium. It renders pages, finds top-level text objects, converts screen positions into PDF coordinates, and saves a new PDF after each edit. Text replacement removes the old page object and inserts a new one. The app does not paint a white box over the text.
- `src/compress.js` uses pdf-lib and fflate to pack eligible uncompressed streams and re-encode supported photos using Canvas. The text and vector page layers stay in the PDF. Image size limits protect mobile memory. Images over 12 megapixels, complex color spaces, masked images, unsupported filters, and some transparency formats are skipped.
- `src/sample.js` generates the travel journal and illustration locally. No example documents are downloaded.

| Preset | Maximum image edge | JPEG quality setting |
| --- | ---: | ---: |
| Light | 2560 px | 0.87 |
| Balanced | 1650 px | 0.72 |
| Strong | 1050 px | 0.48 |

Quality is a browser encoder input. It does not predict percentage savings. Already compact text documents may change very little. Check important photos and scans at high zoom before sharing.

## Limits

- Designed for ordinary unlocked, unsigned PDFs. Keep your original. Test advanced forms, links, and unusual page content in your intended viewer. This is not a document sanitizer or a redaction tool.
- Only direct text runs are editable. A sentence may consist of multiple runs. Text inside images, paths or nested objects may not be selectable. No OCR is included.
- Replacement and added text use standard PDF fonts and a single line of Latin characters, numbers and basic punctuation. Fonts and spacing may differ, and lines do not wrap. A long replacement can exceed the page width.
- Large documents may exceed device memory. Undo history is capped at 18 snapshots, with a soft memory budget of 80 MiB per stack. Reloading or closing the document loses unsaved changes.
- A download is a new copy. The file on disk is never overwritten by the app.

## Develop and test

Use Node.js 22 or newer and npm. From the project directory run

```sh
npm ci
npm run build
npm test
```

The build copies source files and pinned browser dependencies into `dist/`. Change files under `src/` and rebuild. Tests use the actual PDFium WebAssembly engine and generated documents. They cover text extraction, replacement, rotation, annotations, compression, masks, cancellation, and invalid input.

To publish your own copy, deploy the contents of `dist/` to a static host with the correct JavaScript and WebAssembly MIME types. Preserve `third-party.txt` and the bundled dependencies. A content security policy needs to permit local modules and WebAssembly compilation.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for a short test checklist. Report issues with synthetic data and remove personal information from example files.

## License

FoldPDF code is offered under the [MIT license](LICENSE). Third-party code and fonts retain their respective licenses in [third-party notices](dist/third-party.txt).

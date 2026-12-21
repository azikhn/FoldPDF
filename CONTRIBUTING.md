# Contributing to FoldPDF

Please include the browser, device, preset, PDF page count and a minimal reproducible example. Only use test documents you can publicly share. Never attach client PDFs or private paperwork to an issue.

## Changes

1. Edit the source under `src/`. Keep all PDF processing local and explain any change to the supported file formats.
2. Add a small regression test under `tests/` for processing fixes. Prefer generated input over binary fixtures.
3. Rebuild with `npm run build` and run `npm test`.
4. Check the built-in travel journal at a desktop size and a phone width. Compress it at all three levels, change its title, undo and redo, rotate page two, and download. Reopen the output and verify both pages.
5. Describe what changed, why, and any known limitations in the pull request.

The browser JPEG encoder differs across platforms. Test whether the result is valid and smaller, without hard-coding one exact byte size.

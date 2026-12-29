# Diff Checker

**Live (test site):** <https://tools.infy.click/Diff-Checker/>

A tool for tools.infy.click. Finds differences between text, images, documents
(PDF, DOCX, PPTX), spreadsheets (XLSX, CSV) and folders. Everything runs in the
browser; nothing is uploaded. Upload this folder to `htdocs/Diff-Checker/`.

## Screenshots

The page on a computer, with the built-in example.

**Light mode**

![Diff Checker in light mode](screenshots/light.png)

**Dark mode**

![Diff Checker in dark mode](screenshots/dark.png)

## Notes

It uses the shared `theme.js` from the home page repo.

`lib/` holds [pdf.js](https://github.com/mozilla/pdf.js) 4.10.38 (legacy build),
Apache-2.0 license, with the `.mjs` files renamed to `.js`. It includes
[core-js](https://github.com/zloirock/core-js) (MIT) and
[OpenJPEG](https://github.com/uclouvain/openjpeg) (BSD). All three licences are in `lib/`.

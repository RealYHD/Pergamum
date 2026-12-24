# E2E smoke (Phase 3)

Prerequisites: install Chromium once with `npx playwright install chromium`.

Run with `npm run e2e`.

Covers the Phase 3 gate: import a 2-entry BibTeX fixture (one with "dna" in title + customField), search, edit/rename, upload an attachment, capture a DOI, export to .bib, and clean up references via the API.

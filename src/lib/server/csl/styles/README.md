# Bundled CSL styles

Source: https://github.com/citation-style-language/styles (the official CSL
style registry; citationstyles.org links to the same source).

License: each style file is (C) its authors under
Creative Commons Attribution-ShareAlike 3.0 (see the CSL styles repo
LICENSE). The files are vendored unmodified; the CC-BY-SA terms apply to the
style files themselves, not to Pergamum's code.

Bundled: apa, ieee, mla, nature. Add more the same way
(raw.githubusercontent.com/citation-style-language/styles/master/<id>.csl).
Styles whose in-text notation is raised superscript numerals (currently
nature) are listed in `styleUsesSuperscript` in ../styles.ts so the add-on
can apply superscript character formatting.

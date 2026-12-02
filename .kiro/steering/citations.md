---
inclusion: fileMatch
fileMatchPattern: ["apps/**", "README.md", "index.html"]
---

# Citations and licences: exact wording

Use these strings **verbatim**. Do not paraphrase, shorten, translate, re-punctuate or "improve" them. Copy them from here.

## Broadcast 1965

```
Source: FBIS, Broadcasting Stations of the World 1965, Part I — data as of 1 March 1965. U.S. government publication, public domain.
```

This citation does call the data public domain. Keep that phrase. The dash is an em dash.

## Ming Print Index

```
Source: 《全明分省分县刻书考》 (published bibliography of Ming-dynasty imprints), pinyin title index.
```

This citation says nothing about licence or public domain. Do not add anything. Do not call the data or the book public domain. Do not claim a licence for the book. Show the data with this citation only.

## Where the citations appear

Record detail view, page footer, the Data page and the README. In the apps they come from `source.citation` in `archive.config.json`. Never hand-type them into code.

## Licence statements: three, kept separate

1. **Code** in this repository is MIT licensed. The MIT licence covers the code only, not the data.
2. **Broadcast 1965 data**: the citation above, which says public domain.
3. **Ming Print Index data**: the citation above, with no licence claim.

## Banned sentences

Never write either of these, in the README or anywhere else. A test fails if they appear.

- "MIT covers everything"
- "no licence is claimed for either dataset"

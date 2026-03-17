# A Gallery for Lemuen

This gallery page is driven by folder structure, so adding new artwork stays simple.

## How to add new images

1. Put new image folders inside [illustration](/Users/wenjingwang/Documents/Coding/gallery/illustration) or [manga](/Users/wenjingwang/Documents/Coding/gallery/manga).
2. Each smallest folder becomes one gallery card.
3. The card label uses the folder name with any parentheses removed.
4. If the folder name or image filename contains `(draft)` or `（draft）`, the card gets a `Draft` badge.
5. If a folder contains multiple images, the card shows the image count and the lightbox supports paging.

## How to add novels

1. Put each novel in its own folder inside [novel](/Users/wenjingwang/Documents/Coding/gallery/novel).
2. Add one cover image and one `.docx` file to that folder.
3. The gallery card title uses the Word filename.
4. Paragraphs styled as small second size are treated as chapter headings.
5. From the second chapter onward, the reader starts each new chapter on a fresh page.

## Refresh gallery data

Run:

```bash
python3 scripts/generate_gallery_data.py
```

That command rebuilds [gallery-data.js](/Users/wenjingwang/Documents/Coding/gallery/gallery-data.js), which the page reads automatically.

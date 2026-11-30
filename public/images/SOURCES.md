# Fallback image sources

These images are **illustrative category photos only**. They are not evidence of any
reported, lost, found, matched, or returned item. Report photos, when supplied by a
reporter, always take precedence over these fallbacks.

All files are stored locally so the app never hotlinks or depends on a third-party
host at runtime. Sources are Unsplash
([Unsplash License](https://unsplash.com/license)) and Pexels
([Pexels License](https://www.pexels.com/license/)); both permit free commercial and
non-commercial use without attribution. Source URLs and any local grading are
recorded here for traceability. Every file is a 1200×900 (4:3) JPEG.

| Local file | Depicts (verified from source + pixel inspection) | Source / local treatment |
|---|---|---|
| `wallet.jpg` | Brown leather wallet on a neutral surface | https://images.unsplash.com/photo-1579014134953-1580d7f123f3 — contrast and brightness lifted for legibility |
| `keys.jpg` | Silver keys on a light surface | https://images.unsplash.com/photo-1575908539614-ff89490f4a78 — centre crop and contrast lifted |
| `earbuds.jpg` | White wireless earbuds with a blue case | https://www.pexels.com/photo/8553999/ — cropped to 4:3; no text or logos |
| `electronics.jpg` | White over-ear headphones on a soft neutral background | https://www.pexels.com/photo/210927/ — cropped to 4:3; no text or logos |
| `bag.jpg` | Backpack on a dark neutral textile | https://images.unsplash.com/photo-1622560481156-01fc7e1693e6 — shadows lifted for legibility |
| `scarf.jpg` | Warm knitted clothing fabric | https://www.pexels.com/photo/5618175/ — cropped to 4:3; no text or logos |
| `idcard.jpg` | Two blank cards, no personal data or legible text | https://images.unsplash.com/photo-1623305463957-df17547327cb — centre crop; contrast lifted, OCR rechecked |
| `generic.jpg` | Pair of brown leather gloves on a neutral background | https://images.unsplash.com/photo-1673294861057-4584f92b91d2 — contrast normalized |

## Selection rules

- No scenery, faces, logos, readable student IDs, card numbers, QR codes, or personal documents.
- Deterministic mapping in `public/app.js` (`itemArt()`); no random selection.
- Uploaded report photo (`item.photoUrl`) always wins over these fallbacks.
- Every fallback is described in alt text as an illustrative category image.
- Every local file was checked for valid JPEG encoding, non-blank pixel variance, and no OCR-readable text.

# Fallback image sources

These images are **illustrative category photos only**. They are not evidence of any
reported, lost, found, matched, or returned item. Report photos, when supplied by a
reporter, always take precedence over these fallbacks.

All files were downloaded from Unsplash and are used under the
[Unsplash License](https://unsplash.com/license), which permits free commercial and
non-commercial use without attribution. Creator and source URL are recorded here for
traceability. Images were cropped server-side by Unsplash to a consistent 800×600
(4:3) frame with `fit=crop`, then stored locally so the app does not hotlink or
depend on a third-party host at runtime.

| Local file | Depicts (verified from Unsplash alt text) | Source URL |
|---|---|---|
| `wallet.jpg` | Black leather wallet | https://images.unsplash.com/photo-1579014134953-1580d7f123f3 |
| `keys.jpg` | Three silver keys | https://images.unsplash.com/photo-1575908539614-ff89490f4a78 |
| `earbuds.jpg` | White wireless earbuds in charging case | https://images.unsplash.com/photo-1606841837239-c5a1a4a07af7 |
| `electronics.jpg` | Black smartphone with charger cord connected | https://images.unsplash.com/photo-1557767382-97b28f5488e7 |
| `bag.jpg` | Black and brown backpack on neutral textile | https://images.unsplash.com/photo-1622560481156-01fc7e1693e6 |
| `scarf.jpg` | Red and black striped textile (scarf material) | https://images.unsplash.com/photo-1609803384069-19f3e5a70e75 |
| `idcard.jpg` | Two blank cards, no personal data or legible text | https://images.unsplash.com/photo-1623305463957-df17547327cb |
| `generic.jpg` | Pair of brown leather gloves on white background (neutral personal item) | https://images.unsplash.com/photo-1673294861057-4584f92b91d2 |

## Selection rules

- No scenery, faces, logos, readable student IDs, card numbers, QR codes, or personal documents.
- Deterministic mapping in `public/app.js` (`itemArt()`); no random selection.
- Uploaded report photo (`item.photoUrl`) always wins over these fallbacks.
- Every fallback is described in alt text as an illustrative category image.

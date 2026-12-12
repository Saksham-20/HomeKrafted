# Image licences — sourced stock photography

Provenance for every committed image that was not shot for Homekrafted
and is not an owner-supplied asset. All entries below are **real
photographs** downloaded from Pexels under the
[Pexels License](https://www.pexels.com/license/) — free for commercial
use, no attribution owed, modification allowed. None of the Pexels
entries is AI-generated (checked against the platform's AI labels at
download time). Generated banner and occasion art is listed separately in
the last section and is never used as a product photograph.

**These are stand-ins for the demo catalogue.** A stock photograph is a
real photo of a generic dish or object, not the listed maker's actual
product — acceptable for seeded demo storefronts (owner decision,
2026-08-31, M56), and replaced listing-by-listing as real kitchens and
makers upload their own photography. New entries are processed by
`client/scripts/process-stock-images.mjs` (1000×1000 JPEG q80, EXIF
stripped — the M25 privacy rule).

Category tiles under `categories/` that share a name with a row below
are crops of the same file (`sweets-ladoos` ← besan-ladoo, an existing
owner asset; `candles-home` ← sandalwood-soy-candle; `handmade-jewellery`
← oxidised-silver-jhumkas; `art-prints` ← hand-painted-botanical-print;
`personalised-gifts` ← personalised-name-keyring).

| Committed file (under `client/public/images/products/`) | Source | Photographer | Downloaded |
|---|---|---|---|
| motichoor-ladoo.jpg | https://www.pexels.com/photo/5350676/ | Debasish | 2026-08-31 |
| haldi-doodh-mix.jpg | https://www.pexels.com/photo/32144900/ | RM Essentials | 2026-08-31 |
| mixed-veg-pickle.jpg | https://www.pexels.com/photo/7812134/ | ak-photography | 2026-08-31 |
| homemade-granola.jpg | https://www.pexels.com/photo/3872412/ | Polina Tankilevitch | 2026-08-31 |
| banana-chips.jpg | https://www.pexels.com/photo/30622220/ | shootsaga | 2026-08-31 |
| walnut-jaggery-brownies.jpg | https://www.pexels.com/photo/30924033/ | Dalia Aguilar Ochoa | 2026-08-31 |
| sandalwood-soy-candle.jpg | https://www.pexels.com/photo/6755742/ | Vlada Karpovich | 2026-08-31 |
| block-printed-table-runner.jpg | https://www.pexels.com/photo/4566670/ | Ayyappan Ram | 2026-08-31 |
| stoneware-mug-pair.jpg | https://www.pexels.com/photo/28509629/ | Kevyn Lourenço Fotografia | 2026-08-31 |
| brass-diya-set.jpg | https://www.pexels.com/photo/6213685/ | NNCapture | 2026-08-31 |
| oxidised-silver-jhumkas.jpg | https://www.pexels.com/photo/11203816/ | Studio Ani Raja | 2026-08-31 |
| thread-and-bead-necklace.jpg | https://www.pexels.com/photo/12571231/ | Nur Yilmaz | 2026-08-31 |
| hand-painted-botanical-print.jpg | https://www.pexels.com/photo/34385539/ | Cile Klipalet | 2026-08-31 |
| personalised-name-keyring.jpg | https://www.pexels.com/photo/33023215/ | Atelier Kommpass | 2026-08-31 |
| macrame-plant-hanger.jpg | https://www.pexels.com/photo/6471700/ | Chelsea Cook | 2026-08-31 |
| terracotta-planter-pair.jpg | https://www.pexels.com/photo/17962521/ | Ekrulila | 2026-08-31 |
| embroidered-hoop-art.jpg | https://www.pexels.com/photo/10566067/ | Mohamed Rizly | 2026-08-31 |
| crochet-amigurumi-soft-toy.jpg | https://www.pexels.com/photo/39018328/ | anilknhk | 2026-08-31 |

## Browse-hero banners (`client/public/images/site/`)

The photographs behind the `/shop` and `/gifts` hero bands (2026-09-05).
Same licence and the same "never an AI-labelled image" check; cut as
2400×800 strips by `process-stock-images.mjs --banner --focus=…` because
the band is ~5:1 and a square crop of a landscape frame showed one
blurred bowl at 3× zoom. Decorative (`aria-hidden`) — not a listing's
photo, so nothing here is replaced by a maker's upload; swap them only
for owner-shot photography.

| Committed file | Source | Photographer | Focus | Downloaded |
|---|---|---|---|---|
| hero-food.jpg | https://www.pexels.com/photo/29148133/ | Eyes2Soul | 0.68 | 2026-09-05 |
| hero-gifts.jpg | https://www.pexels.com/photo/34769301/ | betül nur akyürek | 0.58 | 2026-09-05 |
| hero-winter-table.jpg | https://www.pexels.com/photo/29148133/ | Eyes2Soul | 0.5 | 2026-11-24 |

`hero-winter-table.jpg` (2026-11-24) is the same Eyes2Soul photograph as
`hero-food.jpg`, cut 2400×1600 by `process-stock-images.mjs --hero` for the
seasonal home page's hero — the 3:1 strip read as squashed at its height.

Two candidates from the same search were rejected and are not committed:
34711401 (jars — retail brand names legible on the lids) and 8312083 /
10011988 (portrait frames; a 3:1 strip of either was one object).

Unrelated but neighbouring licences, for one place to look: the chef
character avatars are Open Peeps by Pablo Stanley (CC0 1.0 — see
`client/scripts/build-chef-avatars.mjs`), and the pincode table is
GeoNames (CC-BY 4.0 — the footer credit is the licence condition, see
CLAUDE.md).

## Generated art — banners, occasions, decoration (2026-12-02)

**Not photographs and not products.** Generated on 2026-12-02 for the home
page's banners and occasion doors, on the owner's instruction ("no
generated pictures for products but we can make the banners and other
things like categories"). Every prompt forbade text, logos, brand marks and
people. Resized to the sizes below as JPEG q82 (mozjpeg) with `sharp`,
metadata stripped. Product photographs never come from here.

| Committed file (under `client/public/images/`) | Made with | Size | Used by |
|---|---|---|---|
| site/banners/winter-gifts.jpg | OpenAI Codex image generation | 2400×800 | launch banner (`WinterLaunch`) |
| site/banners/promo-gifts-winter.jpg | OpenAI Codex image generation | 1600×900 | `PromoPair`, gifts card (plum) |
| site/banners/promo-food-winter.jpg | OpenAI Codex image generation | 1600×900 | `PromoPair`, food card (spruce) |
| site/banners/salt-magic.jpg | OpenAI Codex image generation | 2400×800 | `ComingSoonPair`, The Salt Magic |
| occasions/birthday.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/anniversary.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/baby-shower.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/corporate.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/diwali.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/housewarming.jpg | Google Gemini (Antigravity) image generation | 800×800 | Occasions band |
| occasions/karwa-chauth.jpg | OpenAI Codex image generation | 800×800 | Occasions band |
| occasions/raksha-bandhan.jpg | OpenAI Codex image generation | 800×800 | Occasions band |
| occasions/thank-you.jpg | OpenAI Codex image generation | 800×800 | Occasions band |
| occasions/wedding.jpg | OpenAI Codex image generation | 800×800 | Occasions band |
| site/banners/trio-santa.jpg | OpenAI Codex image generation | 1500×1000 | winter trio (`PromoPair`), Secret Santa |
| site/banners/trio-corporate.jpg | OpenAI Codex image generation | 1500×1000 | winter trio, corporate |
| site/banners/trio-hamper.jpg | OpenAI Codex image generation | 1500×1000 | winter trio, hampers |
| site/banners/home-services.jpg | OpenAI Codex image generation | 1600×900 | `ComingSoonPair`, Home Services |
| site/recipients/{her,him,kids,couples,colleagues,home}.jpg | OpenAI Codex image generation | 600×600 | `RecipientRow` (round) |
| site/decor/pine-corner.webp | OpenAI Codex image generation (transparent) | 360×360 | `PineCorners` |
| site/decor/pine-garland.webp | OpenAI Codex image generation (transparent), trimmed to the garland | 640×109 | `PineGarland` (Bestsellers title) |
| site/decor/winter-pattern.svg | composed from Lucide icon paths (ISC licence) | 640×640 tile | the home page's paper (`HomePage.module.css .winter`) |

The two promo banners were regenerated on dark backdrops the same day
(client: "darker colours for banners") and renamed (`promo-homefood.jpg` →
`promo-food-winter.jpg`, `promo-gifting.jpg` → `promo-gifts-winter.jpg`) so
no image cache serves the old picture.

Each occasion door's colour is sampled from its picture's backdrop
(`client/lib/occasion-tiles.ts`) — replace a picture, re-sample its tint.

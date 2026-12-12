/**
 * GENERATED — do not edit. Run `npm run theme`.
 *
 * Source: client/styles/tokens.css then client/styles/tokens.extend.css,
 * in that cascade order, so the two values the extend layer deliberately
 * OVERRIDES (--hk-muted / --hk-muted-2 for contrast, --hk-dur for tempo)
 * are the ones that land here. See scripts/generate-theme.mjs.
 *
 * 47 colours · 6 type roles · 83 tokens total.
 */

export const colors = {
  "pine": "#234233",
  "pineDeep": "#1b3327",
  "pineGradA": "#2f5540",
  "pineGradB": "#325a44",
  "pineTint": "#eff3ea",
  "gold": "#b98724",
  "goldBright": "#e4c874",
  "goldTint": "#fbf1d6",
  "goldBorder": "#e4cf8f",
  "terracotta": "#b65d3c",
  "whatsapp": "#1fa855",
  "whatsappDeep": "#128c3e",
  "whatsappTint": "#f1f7f2",
  "whatsappBorder": "#d3e6d9",
  "ink": "#1a140e",
  "ink2": "#4a4335",
  "ink3": "#5b5344",
  "muted": "#766c5d",
  "muted2": "#6f6a5e",
  "bg": "#f7f1e6",
  "surface": "#ffffff",
  "surface2": "#fbfbfa",
  "surface3": "#f7f7f5",
  "border": "#e5dcc9",
  "border2": "#e5e2da",
  "divider": "#efede7",
  "success": "#3c6b47",
  "successTint": "#e7f6ec",
  "onPine": "#eadfc9",
  "goldTextSm": "#886815",
  "footerInk": "#c7d3c5",
  "footerInk2": "#a9bcae",
  "footerMuted": "#9fb3a5",
  "footerMono": "#869c90",
  "footerBorder": "#2c473a",
  "whatsappText": "#10803a",
  "terracottaText": "#a04d2e",
  "scrollbar": "#d9cdb4",
  "saffron": "#d97706",
  "saffronDeep": "#b45309",
  "saffronTint": "#fffbeb",
  "saffronBorder": "#fcd34d",
  "terracottaAccent": "#c05621",
  "inkHigh": "#1a140e",
  "terracottaTint": "#f6e7e0",
  "surfaceSoft": "#fffcf5",
  "pineTurn": "#315a50"
} as const;

export const space = {
  "s1": 4,
  "s2": 8,
  "s3": 12,
  "s4": 16,
  "s5": 20,
  "s6": 26,
  "s7": 34,
  "s8": 44,
  "s0": 2
} as const;

export const radius = {
  "rSm": 8,
  "rMd": 11,
  "rLg": 16,
  "rXl": 20,
  "rPill": 999,
  "rControl": 6,
  "rTab": 4
} as const;

export const type = {
  "h1": {
    "weight": 700,
    "size": {
      "min": 34,
      "vw": 4.4,
      "max": 58
    },
    "lineRatio": 1.04,
    "family": "Fraunces",
    "fontFamily": "Fraunces_700Bold"
  },
  "h2": {
    "weight": 600,
    "size": 28,
    "lineRatio": 1.1,
    "family": "Fraunces",
    "fontFamily": "Fraunces_600SemiBold"
  },
  "h3": {
    "weight": 600,
    "size": 24,
    "lineRatio": 1.08,
    "family": "Fraunces",
    "fontFamily": "Fraunces_600SemiBold"
  },
  "cardTitle": {
    "weight": 600,
    "size": 17,
    "lineRatio": 1.15,
    "family": "Fraunces",
    "fontFamily": "Fraunces_600SemiBold"
  },
  "body": {
    "weight": 400,
    "size": 15,
    "lineRatio": 1.6,
    "family": "HankenGrotesk",
    "fontFamily": "HankenGrotesk_400Regular"
  },
  "small": {
    "weight": 400,
    "size": 13,
    "lineRatio": 1.5,
    "family": "HankenGrotesk",
    "fontFamily": "HankenGrotesk_400Regular"
  }
} as const;

export const shadow = {
  "card": {
    "boxShadow": "0 14px 30px -18px rgba(35,66,51,.40)",
    "color": "#234233",
    "offset": {
      "width": 0,
      "height": 14
    },
    "radius": 15,
    "spread": -18,
    "opacity": 0.4,
    "elevation": 7
  },
  "stage": {
    "boxShadow": "0 30px 70px -30px rgba(27,51,39,.50)",
    "color": "#1b3327",
    "offset": {
      "width": 0,
      "height": 30
    },
    "radius": 35,
    "spread": -30,
    "opacity": 0.5,
    "elevation": 15
  }
} as const;

export const misc = {
  "fontDisplay": "Fraunces",
  "fontBody": "HankenGrotesk",
  "fontMono": "IBMPlexMono",
  "eyebrowSpacing": 0.16,
  "ease": [
    0.2,
    0.7,
    0.2,
    1
  ],
  "dur": 360,
  "pageTitle": {
    "min": 30,
    "vw": 3.4,
    "max": 40
  },
  "s1h": 6,
  "s2h": 10,
  "s3h": 14,
  "sectionY": 72,
  "sectionYTight": 40
} as const;

export const families = {
  "display": "Fraunces",
  "body": "HankenGrotesk",
  "mono": "IBMPlexMono"
} as const;

/** Every `--hk-*` name in the two CSS files, camelCased. The parity spec reads this. */
export const TOKEN_NAMES = [
  "bg",
  "body",
  "border",
  "border-2",
  "card-title",
  "divider",
  "dur",
  "ease",
  "eyebrow-spacing",
  "font-body",
  "font-display",
  "font-mono",
  "footer-border",
  "footer-ink",
  "footer-ink-2",
  "footer-mono",
  "footer-muted",
  "gold",
  "gold-border",
  "gold-bright",
  "gold-text-sm",
  "gold-tint",
  "h1",
  "h2",
  "h3",
  "ink",
  "ink-2",
  "ink-3",
  "ink-high",
  "muted",
  "muted-2",
  "on-pine",
  "page-title",
  "pine",
  "pine-deep",
  "pine-grad-a",
  "pine-grad-b",
  "pine-tint",
  "pine-turn",
  "r-control",
  "r-lg",
  "r-md",
  "r-pill",
  "r-sm",
  "r-tab",
  "r-xl",
  "s0",
  "s1",
  "s1h",
  "s2",
  "s2h",
  "s3",
  "s3h",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
  "saffron",
  "saffron-border",
  "saffron-deep",
  "saffron-tint",
  "scrollbar",
  "section-y",
  "section-y-tight",
  "shadow-card",
  "shadow-stage",
  "small",
  "success",
  "success-tint",
  "surface",
  "surface-2",
  "surface-3",
  "surface-soft",
  "terracotta",
  "terracotta-accent",
  "terracotta-text",
  "terracotta-tint",
  "whatsapp",
  "whatsapp-border",
  "whatsapp-deep",
  "whatsapp-text",
  "whatsapp-tint"
] as const;

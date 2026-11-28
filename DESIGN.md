---
version: alpha
name: Apple-design-analysis
description: A restrained interface whose UI chrome recedes behind the content. SF Pro Display headlines with negative letter-spacing, a single Action Blue (#0066cc) interactive color, hairline borders instead of shadows, and no decorative gradients.

colors:
  primary: '#0066cc'
  primary-focus: '#0071e3'
  primary-on-dark: '#2997ff'
  ink: '#1d1d1f'
  body: '#1d1d1f'
  body-on-dark: '#ffffff'
  body-muted: '#cccccc'
  ink-muted-80: '#333333'
  ink-muted-48: '#7a7a7a'
  ink-secondary: '#6e6e73'
  divider-soft: '#f0f0f0'
  hairline: '#e0e0e0'
  canvas: '#ffffff'
  canvas-parchment: '#f5f5f7'
  surface-pearl: '#fafafc'
  on-primary: '#ffffff'
  on-dark: '#ffffff'

typography:
  display-lg:
    fontFamily: 'SF Pro Display, system-ui, -apple-system, sans-serif'
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: 0
  display-md:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 34px
    fontWeight: 600
    lineHeight: 1.47
    letterSpacing: -0.374px
  tagline:
    fontFamily: 'SF Pro Display, system-ui, -apple-system, sans-serif'
    fontSize: 21px
    fontWeight: 600
    lineHeight: 1.19
    letterSpacing: 0.231px
  body-strong:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.24
    letterSpacing: -0.374px
  body:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.47
    letterSpacing: -0.374px
  caption:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: -0.224px
  caption-strong:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.29
    letterSpacing: -0.224px
  button-utility:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.29
    letterSpacing: -0.224px
  fine-print:
    fontFamily: 'SF Pro Text, system-ui, -apple-system, sans-serif'
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.0
    letterSpacing: -0.12px

rounded:
  none: 0px
  xs: 5px
  sm: 8px
  md: 11px
  lg: 18px
  pill: 9999px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 17px
  lg: 24px
  xl: 32px
  xxl: 48px

components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: 11px 22px
  button-primary-focus:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.pill}'
  button-primary-active:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.pill}'
  button-secondary-pill:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.primary}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: 11px 22px
  button-dark-utility:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.on-dark}'
    typography: '{typography.button-utility}'
    rounded: '{rounded.sm}'
    padding: 8px 15px
  button-pearl-capsule:
    backgroundColor: '{colors.surface-pearl}'
    textColor: '{colors.ink-muted-80}'
    typography: '{typography.caption}'
    rounded: '{rounded.md}'
    padding: 8px 14px
  text-link:
    backgroundColor: transparent
    textColor: '{colors.primary}'
    typography: '{typography.body}'
  text-link-on-dark:
    backgroundColor: transparent
    textColor: '{colors.primary-on-dark}'
    typography: '{typography.body}'
  utility-card:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
    typography: '{typography.body-strong}'
    rounded: '{rounded.lg}'
    padding: 24px
  option-chip:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
    typography: '{typography.caption}'
    rounded: '{rounded.pill}'
    padding: 12px 16px
  option-chip-selected:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
    rounded: '{rounded.pill}'
  search-input:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
    typography: '{typography.body}'
    rounded: '{rounded.pill}'
    padding: 12px 20px
    height: 44px
  floating-sticky-bar:
    backgroundColor: '{colors.canvas-parchment}'
    textColor: '{colors.ink}'
    typography: '{typography.body}'
    height: 64px
    padding: 12px 32px
---

> **Application change (2026-11-21, owner-approved): an identity colour layer.** This application deliberately adds a
> third colour layer on top of this file: the `--tone-*` identity tones of
> [docs/design/visual-language.md](docs/design/visual-language.md), shown on icon tiles, avatars, chips, stat tiles and
> charts. It replaces the sentence "color is either pure white or an off-white parchment" for those elements only.
> This file still governs the action layer (one Action Blue, buttons, links, focus), type, spacing, hairlines and
> the absence of shadows; identity tones never colour a button or a link. A template upgrade must keep the layer.
>
> **Owner order (2026-11-21): no pill buttons.** Every button, field and segmented control is a rounded rectangle at
> `--radius-control` (8px); `{rounded.pill}` below now applies only to status badges. See "Departures" at the end.

## Overview

A **near-invisible UI**: chrome recedes so the content can speak. Typography is confident but quiet; color is either pure white or an off-white parchment; interactive elements are a single, quiet blue. There is no decorative chrome — no gradients, no decorative frames, no shadows on headlines, cards or buttons. Separation comes from hairline borders and surface-color changes rather than elevation.

**Key Characteristics:**

- UI recedes so the content can speak.
- Single blue accent (`{colors.primary}` — #0066cc) carries every interactive element. No second brand color exists.
- Two button grammars: blue pill CTAs (`{rounded.pill}`) and compact utility rects (`{rounded.sm}`).
- SF Pro Display + SF Pro Text — negative letter-spacing at display sizes for the signature "Apple tight" headline feel.
- No shadows on UI chrome; hairlines and surface changes provide structure.

## Colors

### Brand & Accent

- **Action Blue** (`{colors.primary}` — #0066cc): The single brand-level interactive color. All text links, all blue pill CTAs, and the focus ring root. The quiet but universal "click me" signal. Press state shifts via the active scale transform rather than a hex change.
- **Focus Blue** (`{colors.primary-focus}` — #0071e3): A marginally brighter sibling of Action Blue, reserved for the keyboard focus ring on buttons (`outline: 2px solid`).
- **Sky Link Blue** (`{colors.primary-on-dark}` — #2997ff): A brighter blue used on dark surfaces for in-copy links and inline callouts, where Action Blue would disappear against the dark background.

### Surface

- **Pure White** (`{colors.canvas}` — #ffffff): The dominant canvas. Content and utility cards.
- **Parchment** (`{colors.canvas-parchment}` — #f5f5f7): The signature Apple off-white. Used for alternating light regions and as the default page canvas behind utility cards. Just different enough from white to create rhythm.
- **Pearl Button** (`{colors.surface-pearl}` — #fafafc): A near-white used as the fill for secondary "ghost" buttons — lighter than the parchment canvas so the button still reads as a button against `{colors.canvas-parchment}`.

### Text

- **Near-Black Ink** (`{colors.ink}` — #1d1d1f): The voice of every headline, every body paragraph, and the dark utility button's fill. Chosen instead of pure black to keep the page feeling soft rather than printed.
- **Body** (`{colors.body}` — #1d1d1f): Same hex as ink — one near-black tone for all text on light surfaces.
- **Body On Dark** (`{colors.body-on-dark}` — #ffffff): All text on dark surfaces.
- **Body Muted** (`{colors.body-muted}` — #cccccc): Secondary copy on dark surfaces where pure white would be too loud.
- **Ink Muted 80** (`{colors.ink-muted-80}` — #333333): Body text on the white Pearl Button surface — slightly softer than pure black.
- **Ink Muted 48** (`{colors.ink-muted-48}` — #7a7a7a): Disabled button text only. It reaches only 4.29:1 on white and 3.94:1 on Parchment, below WCAG AA for readable text.
- **Ink Secondary** (`{colors.ink-secondary}` — #6e6e73): Supporting and muted text that must stay readable (4.66:1 on Parchment, 5.07:1 on white).

### Hairlines & Borders

- **Divider Soft** (`{colors.divider-soft}` — #f0f0f0): The "border" tone on secondary buttons — functions as a ring shadow rather than a hard line. In production, often applied as `rgba(0, 0, 0, 0.04)`.
- **Hairline** (`{colors.hairline}` — #e0e0e0): The 1px hairline border on utility cards and option chips.

### Gradients

**No decorative gradients.** No gradient-based design tokens exist.

## Typography

### Font Family

- **Display**: `SF Pro Display, system-ui, -apple-system, sans-serif` — Apple's proprietary display face, optimized for sizes ≥ 19px. Defines the voice of every headline.
- **Body / UI**: `SF Pro Text, system-ui, -apple-system, sans-serif` — the text-optimized variant used for body copy, captions, buttons, and links below 20px.
- **OpenType features**: `font-variant-numeric: numerator` is enabled on numeric links (pricing tables, spec sheets). Display sizes rely on tight tracking rather than contextual ligatures.

### Hierarchy

| Token                         | Size | Weight | Line Height | Letter Spacing | Use                                                |
| ----------------------------- | ---- | ------ | ----------- | -------------- | -------------------------------------------------- |
| `{typography.display-lg}`     | 40px | 600    | 1.10        | 0              | Large headlines                                    |
| `{typography.display-md}`     | 34px | 600    | 1.47        | -0.374px       | Section heads (SF Pro Text at display proportions) |
| `{typography.tagline}`        | 21px | 600    | 1.19        | 0.231px        | Taglines and category names                        |
| `{typography.body-strong}`    | 17px | 600    | 1.24        | -0.374px       | Inline strong emphasis                             |
| `{typography.body}`           | 17px | 400    | 1.47        | -0.374px       | Default paragraph                                  |
| `{typography.caption}`        | 14px | 400    | 1.43        | -0.224px       | Secondary captions, button text                    |
| `{typography.caption-strong}` | 14px | 600    | 1.29        | -0.224px       | Emphasized captions                                |
| `{typography.button-utility}` | 14px | 400    | 1.29        | -0.224px       | Utility button labels                              |
| `{typography.fine-print}`     | 12px | 400    | 1.0         | -0.12px        | Fine-print                                         |

### Principles

- **Negative letter-spacing at display sizes.** Every headline at 17px and up carries a slight tracking tighten (`-0.12 → -0.374px`). This produces the iconic "Apple tight" headline cadence. Never used at 12px or below.
- **Body copy at 17px, not 16px.** Apple breaks the SaaS convention and runs paragraph text at 17px. The extra pixel gives the page an unmistakable "reading, not scanning" pace.
- **Weight 600, not 700, for headlines.** Headlines sit at weight 600. Weight 700 is used sparingly for `{typography.tagline}` (21px) when a touch more assertion is needed.
- **Line-height is context-specific.** Display sizes use 1.07–1.19 (tight). Body uses 1.47.
- **Weight 500 is deliberately absent.** The ladder is 400 / 600 / 700. Mid-weight readings always use 600.

### Note on Font Substitutes

SF Pro is Apple's proprietary system font. When building off-system:

- Use `system-ui, -apple-system, BlinkMacSystemFont` as the first stack entry — on macOS/iOS/Safari this resolves to the real SF Pro.
- For non-Apple platforms, **Inter** (Google Fonts, variable) is the closest open-source equivalent. Inter at weight 600 with `font-feature-settings: "ss03"` approximates SF Pro's rounded "a" character.
- Nudge `letter-spacing` down by `-0.01em` on display sizes to re-create the Apple tight feel; Inter's default tracking runs slightly wider than SF Pro.
- For body text, tighten line-height by `0.03` (from 1.47 → 1.44) when substituting Inter — Inter's taller x-height needs less leading.

## Layout

### Spacing System

- **Base unit:** 8px. Sub-base values (2, 4, 5, 6, 7) are used for tight typographic adjustments; structural layout snaps to 8/12/16/20/24.
- **Tokens:** `{spacing.xxs}` 4px · `{spacing.xs}` 8px · `{spacing.sm}` 12px · `{spacing.md}` 17px · `{spacing.lg}` 24px · `{spacing.xl}` 32px · `{spacing.xxl}` 48px.
- **Card padding:** `{spacing.lg}` (24px) inside utility grid cards.
- **Button padding:** 8–11px vertical, 15–22px horizontal.

### Grid & Container

- **Max content width:** ~1440px; wider screens lock the content and let margins absorb the extra width.
- **Column patterns:** 3 to 5 column utility card grid.
- **Gutters:** 20–24px between cards in a utility grid.

## Elevation & Depth

| Level         | Treatment                                   | Use                                  |
| ------------- | ------------------------------------------- | ------------------------------------ |
| Flat          | No shadow, no border                        | Body sections                        |
| Soft hairline | 1px `rgba(0, 0, 0, 0.08)` border            | Utility cards, frosted-bar separator |
| Backdrop blur | `backdrop-filter: blur(N)` on Parchment 80% | The floating sticky bar              |

**Shadow philosophy.** No drop-shadows on cards, buttons or text. Elevation in the UI comes from (a) surface-color change and (b) backdrop-blur on sticky bars.

## Shapes

### Border Radius Scale

| Token            | Value        | Use                                                                           |
| ---------------- | ------------ | ----------------------------------------------------------------------------- |
| `{rounded.none}` | 0px          | Edge-to-edge regions (no corner rounding)                                     |
| `{rounded.xs}`   | 5px          | Inline links when styled as subtle chips (rare)                               |
| `{rounded.sm}`   | 8px          | Dark utility buttons, inline card imagery                                     |
| `{rounded.md}`   | 11px         | White Pearl Button capsules                                                   |
| `{rounded.lg}`   | 18px         | Utility cards                                                                 |
| `{rounded.pill}` | 9999px       | Primary blue pill CTAs, option chips, search input — the signature Apple pill |
| `{rounded.full}` | 9999px / 50% | Circular controls                                                             |

## Components

### Buttons

**`button-primary`** — The signature action. Background `{colors.primary}` (Action Blue #0066cc), text `{colors.on-primary}` in `{typography.body}` (SF Pro Text 17px / 400), rounded `{rounded.pill}` (full pill — capsule-shaped), padding 11px × 22px. The full-pill radius IS the brand action signal.

- Active state: `{component.button-primary-active}` — `transform: scale(0.95)` (the system-wide micro-interaction).
- Focus state: `{component.button-primary-focus}` — 2px solid `{colors.primary-focus}` outline.

**`button-secondary-pill`** — Used as the second CTA when two blue pills appear together. Background transparent, text `{colors.primary}`, 1px solid `{colors.primary}` border, rounded `{rounded.pill}`, padding 11px × 22px. Reads as a "ghost pill."

**`button-dark-utility`** — Compact utility actions. Background `{colors.ink}` (#1d1d1f), text `{colors.on-dark}` in `{typography.button-utility}` (14px / 400 / -0.224px tracking), rounded `{rounded.sm}` (8px), padding 8px × 15px. Active state shrinks via `transform: scale(0.95)`.

**`button-pearl-capsule`** — Secondary button inside cards. Background `{colors.surface-pearl}` (#fafafc), text `{colors.ink-muted-80}` in `{typography.caption}` (14px), 3px solid `{colors.divider-soft}` border (functions as a soft ring rather than a visible line), rounded `{rounded.md}` (11px), padding 8px × 14px.

**`text-link`** — Inline body links in `{colors.primary}` (Action Blue). Underlined or non-underlined per context.

**`text-link-on-dark`** — Inline body links on dark surfaces in `{colors.primary-on-dark}` (Sky Link Blue #2997ff) — Action Blue would disappear against a dark background.

### Cards & Containers

**`utility-card`** — Grid card. Background `{colors.canvas}` (white), 1px solid `{colors.hairline}` border, rounded `{rounded.lg}` (18px), padding `{spacing.lg}` (24px). Title in `{typography.body-strong}` (17px / 600), value in `{typography.body}` (17px / 400), and a `{component.text-link}` action. No shadow.

**`option-chip`** — Pill-shaped tappable option cell. Background `{colors.canvas}`, text `{colors.ink}` in `{typography.caption}`, rounded `{rounded.pill}`, padding 12px × 16px. Arranged in a grid of 4–5 options per row.

**`option-chip-selected`** — Selected state. Border upgrades to 2px solid `{colors.primary-focus}`. Same shape, same content.

**`floating-sticky-bar`** — Floats at the bottom of the viewport during scroll. Background `{colors.canvas-parchment}` at 80% opacity with `backdrop-filter: blur(N)`, height 64px, padding 12px × 32px. Left: running total in `{typography.body}`. Right: `{component.button-primary}`.

### Inputs & Forms

**`search-input`** — Background `{colors.canvas}`, text `{colors.ink}` in `{typography.body}` (17px), 1px solid `rgba(0, 0, 0, 0.08)` border, rounded `{rounded.pill}` (full pill — search is also pill-shaped, matching the CTA grammar), padding 12px × 20px, height 44px. Leading icon: search glyph at 14px, muted tint.

## Do's and Don'ts

### Do

- Use `{colors.primary}` (Action Blue #0066cc) for every interactive element — links, pill CTAs, focus signals — and nothing else. The single accent is non-negotiable.
- Set headlines in `{typography.display-lg}` or `{typography.display-md}` with negative letter-spacing (`-0.28 → -0.374px`) to get the signature "Apple tight" cadence.
- Run body copy at `{typography.body}` (17px / 400 / 1.47 / -0.374px) — not 16px.
- Reserve `{rounded.pill}` for the primary blue CTA and any other element that should read as an "action" (option chips, search input, sticky bar CTA).
- Use `transform: scale(0.95)` as the active/press state on every button — it's the system-wide micro-interaction.

### Don't

- Don't introduce a second accent color; every "click me" signal is `{colors.primary}` (Action Blue).
- Don't add shadows to cards, buttons, or text.
- Don't separate different pieces of information with a dot (`·`, `•`) anywhere in the UI. Put each piece in its own chip, column, or line instead. (Owner rule, 2026-11-20.)
- Don't give a card (a framed or tinted box: list item, tile, notice, diagram node) a border or coloured bar on only one side, such as a left accent bar or a top strip. Show its state with the whole frame's colour, a tint, or a chip. Layout lines are fine: the rule under the top bar, the sidebar edge, the divider between panes, tab underlines, table row rules and menu separators stay. (Owner rule, 2026-11-20.)
- Don't use gradients as decorative backgrounds.
- Don't set body copy at weight 500 — the ladder is 400 / 600 / 700, with 500 deliberately absent. Body is always 400; strong inline is 600; display is 600.
- Don't tighten line-height below 1.47 for body copy.
- Don't mix radii grammars — use `{rounded.sm}` for compact utility, `{rounded.lg}` for utility cards, `{rounded.pill}` for pills, and nothing in between (except the rare `{rounded.md}` Pearl Button).
- Don't use `{colors.primary-on-dark}` (Sky Link Blue) on light surfaces — it's the dark-surface-only variant. Action Blue is for light surfaces.

## Responsive Behavior

### Touch Targets

- Minimum 44 × 44px. `{component.button-primary}` lands at ~44 × 100px (with the full-pill radius making the visible hit area more generous than the label suggests).

## Iteration Guide

1. Focus on ONE component at a time. Reference its YAML key directly (`{component.utility-card}`, `{component.search-input}`).
2. Variants of an existing component (`-active`, `-focus`, `-selected`) live as separate entries in `components:`.
3. Use `{token.refs}` everywhere — never inline hex.
4. Never document hover. Default and Active/Pressed states only.
5. Display headlines stay SF Pro Display 600 with negative letter-spacing. Body stays SF Pro Text 400 at 17px. The boundary is unbreakable.

## Dark Mode

Derived for the application theme; contrast measured against WCAG AA.

| Role                      | Value                                   | Notes                                              |
| ------------------------- | --------------------------------------- | -------------------------------------------------- |
| Page                      | #161617                                 | Foreground #f5f5f7 (16.6:1)                        |
| Card / popover            | #1d1d1f (`{colors.ink}`)                | Text #ffffff (16.8:1)                              |
| Primary action            | #2997ff (`{colors.primary-on-dark}`)    | Label #1d1d1f (5.58:1); white on it is only 3.02:1 |
| Secondary / muted surface | #2a2a2c                                 | Muted text #a1a1a6 (5.57:1 on it, 6.54:1 on cards) |
| Highlighted item          | #1f2a38                                 | Text #6ab4ff (6.63:1)                              |
| Focus ring                | #2997ff                                 |                                                    |
| Borders                   | white at 10% (general) and 15% (inputs) |                                                    |

## Application Theme Mapping

How this file reaches the application: `client/theme/themes/compact.css` and `default.css` (Spacious) carry the tokens; pages use only the semantic Tailwind classes.

| DESIGN.md                                                                                   | Theme token                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{colors.canvas-parchment}` #f5f5f7                                                         | `--sidebar`, `--muted`, `--secondary`: the navigation (rail and second tier) is the alternating region beside the white canvas, and a table's header bar, icon tiles and chips are parchment so they read on white                                                                                                                                                                                                                                                                               |
| `{colors.canvas}` #ffffff                                                                   | `--background`, `--card`, `--popover`: white is the dominant working canvas (UI redesign 2026-11-21; before it, parchment was `--background` and lists sank into it, see `docs/design/table.md` "Bề mặt của bảng")                                                                                                                                                                                                                                                                               |
| `{colors.ink}` #1d1d1f                                                                      | `--foreground`, `--card-foreground`, `--popover-foreground`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `{colors.ink-muted-80}` #333333                                                             | `--secondary-foreground`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `{colors.ink-secondary}` #6e6e73                                                            | `--muted-foreground`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `{colors.primary}` #0066cc / `{colors.on-primary}`                                          | `--primary` / `--primary-foreground` (5.57:1)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `{colors.primary-focus}` #0071e3                                                            | `--ring`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Primary tint #edf3fa with `{colors.primary}` text (4.98:1)                                  | `--accent` / `--accent-foreground` (hovered menu items)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Soft hairline rgba(0, 0, 0, 0.08)                                                           | `--border`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `{colors.hairline}` #e0e0e0                                                                 | `--input`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `{colors.ink}`, `{colors.primary-on-dark}`, `{colors.body-muted}`                           | Sign-in brand panel (`--auth-brand-*`); the panel itself is removed from the sign-in pages, so the tokens are kept unused for template upgrades                                                                                                                                                                                                                                                                                                                                                  |
| SF Pro Text / Display, Inter off Apple platforms                                            | `--font-sans` / `--font-heading` (`@fontsource-variable/inter`, Latin and Vietnamese)                                                                                                                                                                                                                                                                                                                                                                                                            |
| Radius scale                                                                                | `--radius: 0.8rem`: cards and dialogs (`rounded-xl`) ≈ 18px = `{rounded.lg}`, `rounded-md` ≈ 10px ≈ `{rounded.md}`, `rounded-sm` ≈ 8px = `{rounded.sm}`; buttons and inputs (`rounded-lg`) ≈ 13px                                                                                                                                                                                                                                                                                                |
| No shadows on cards, buttons, inputs                                                        | `--shadow-2xs`, `--shadow-xs`, `--shadow-sm` set to `0 0 #0000`                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `{component.button-primary}` and `{component.button-secondary-pill}`, as rounded rectangles | Owner order 2026-11-21 (no pill buttons): one control corner, `--radius-control: 0.5rem` (8px, both presets), for every `group/button` (every `buttonVariants()` result except multi-line `h-auto` ones), input, textarea, select and combobox trigger, input group, toggle and segmented tab list; a button inside an input group and a segmented tab take `calc(var(--radius-control) - 3px)`. Rule in each preset file; padding is the primitive's own. Icon-only buttons are rounded squares |
| Negative tracking at display sizes                                                          | `client/styles.css` base layer: `h1`–`h6` and `.font-heading` get `letter-spacing: -0.02em` (display tracking ≈ -0.01em plus the -0.01em Inter nudge), except `text-xs`; an explicit `tracking-*` class still wins, so `PageHeader` keeps its -0.035em and the sign-in headings their `tracking-tight` (-0.025em)                                                                                                                                                                                |
| Headlines at weight 600, no 500                                                             | `client/styles.css`: bare `h1`–`h6` default to 600 in the base layer, and an unlayered rule lifts `font-medium` headings (`h1`–`h6`, `.font-heading`, including the shadcn Card, Dialog, Sheet, Popover, AlertDialog and Empty titles) to 600; deliberate `font-normal` and `font-bold` headings keep theirs. Body text, labels and buttons keep 500 where they use it                                                                                                                           |
| Body 17px / 1.47                                                                            | Spacious only (`--text-base`); Compact keeps 16px and the template spacing for data-heavy screens                                                                                                                                                                                                                                                                                                                                                                                                |
| Press: `transform: scale(0.95)` on every button                                             | `client/styles.css`: `group/button` elements take `scale: 0.95` while pressed (in place of the primitive's 1px drop); disabled buttons and menu triggers (`aria-haspopup`) stay still                                                                                                                                                                                                                                                                                                            |
| `{component.button-primary-focus}`: 2px solid `{colors.primary-focus}`                      | `client/styles.css`: keyboard focus on any `group/button` (destructive included) is a 2px solid `--ring` outline offset 2px, with no glow; inputs, tabs, menu items and other controls keep the template's half-strength border and faint halo                                                                                                                                                                                                                                                   |
| `{component.text-link}` in Action Blue                                                      | `client/styles.css`: links inside field, alert, dialog, alert-dialog and empty-state descriptions and on the sign-in pages are `--primary`; their underline is unchanged. Navigation, breadcrumbs and record titles keep their neutral color                                                                                                                                                                                                                                                     |
| Account root types in pickers (docs/design/accounting-ui.md) | `--root-asset`, `--root-liability`, `--root-equity`, `--root-income`, `--root-expense` and their `-fg` text colours: aliases of `--tone-blue`, `--tone-orange`, `--tone-violet`, `--tone-green`, `--tone-rose` (identity tones, not status colours), declared in both presets and both modes; a ledger account's number in `CatalogPicker` takes the `-fg` of its root |
| Overlays (dialogs, sheets): scrim, one soft shadow, radius, padding, motion                 | `--overlay-scrim` (0.24 light, 0.56 dark) for dialogs, `--overlay-scrim-panel` (0.14, 0.44) beside a drawer or sheet, `--overlay-shadow`, `--overlay-radius` (= `--radius-xl`), `--overlay-pad` (24px, Compact 20px), `--overlay-enter` (180ms); no blur on the scrim (owner choice of direction A, 2026-11-24; `client/styles.css`, `docs/design/dialogs.md`)                                                                                                                                   |

Departures, deliberate:

- Menus, popovers, dialogs and toasts keep `shadow-md` and above: they float over content and need to separate from it. This file only forbids shadows on cards, buttons and text.
- Destructive, success and warning colors and the five chart series keep the template values; this file defines none, and charts need more than one hue.
- Document statuses get one bright colour each (owner rule, 2026-11-21). The status tokens and their values live in `docs/design/table.md` item 4; a new status gets a new bright colour chosen by the owner and its own `--status-<name>` token, never a reused one. They mark state, not interaction, so they are not a second accent; buttons and links still use only `{colors.primary}`, and no status colour equals it.
- No button is a pill (owner order 2026-11-21, overriding `{rounded.pill}` for buttons, option chips and the search input): every action is a rounded rectangle at `--radius-control`, so a pill always means a status (`StatusBadge`) and a circle a person (avatar). Destructive buttons keep the template's red tint and label, secondary buttons their parchment fill. Labelled outline buttons follow `{component.button-secondary-pill}`'s colours only: transparent fill with `--primary` border and label, and the `--accent` tint when hovered or open; icon-only outline buttons (no `px-*` class) keep the neutral border so pagination and toolbar icons stay quiet. A disabled primary or destructive button turns grey (`--muted` fill, `--muted-foreground` label, `--border` frame) at full opacity instead of a faded blue, so it never reads as enabled (`client/styles.css`). Under a finger (`pointer: coarse`) every button, input, select, tab, toggle, sortable table header and "+N" trigger is at least 44px high and icon buttons are 44px squares; a mouse keeps the desktop sizes. The rules find buttons by the `group/button` class and `size-*` classes because the shadcn Button primitive marks no variant or size; if a later Button version renames them, update the rules. `tests/playwright/control-shape.test.ts` checks every variant and size.
- Dark mode: the page stays #161617, the sidebar is #1d1d1f (one step above it) and its selected entry #2a2a2c, so navigation and canvas separate as parchment and white do in light mode.
- The page area keeps the template's faint gradient in its top-right corner (`.app-brand-surface` in `client/styles.css`: `--primary` at 6% fading to transparent over 18rem), although this file allows no decorative gradients. The owner kept it on purpose after trying the page without it. It follows `--primary`, so it stays Action Blue in light mode and Sky Link Blue in dark mode.
- `index.html` repeats `--background` and `--primary` as literals for the pre-JavaScript loading mark and `theme-color`.

## Known Gaps

- Form validation and error states are not documented; only the neutral search input is.
- The exact backdrop-filter blur radius on `{component.floating-sticky-bar}` is platform-dependent; production CSS uses `saturate(180%) blur(20px)` as a typical baseline but the value isn't formalized as a token.

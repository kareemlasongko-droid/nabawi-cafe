---
name: Nabawi Cafe & Resto Design System
description: Botanical Moroccan riverside visual system for customer table ordering (clean daylight surface) and high-contrast staff operations (warm cream & deep forest).
colors:
  forest-950: "#14231a"
  forest-900: "#1b3325"
  forest-800: "#22402e"
  forest-700: "#2f5a3c"
  forest-600: "#3a6b47"
  cream-50: "#fffdf8"
  cream-100: "#fbf3e2"
  cream-200: "#f3e4c8"
  bersih-0: "#ffffff"
  bersih-50: "#fafafa"
  bersih-100: "#f1f0ee"
  bersih-200: "#e6e6e6"
  bersih-300: "#d9d7d4"
  tinta-900: "#16130f"
  tinta-700: "#4a443f"
  tinta-500: "#6f665c"
  sela-50: "#fff4ec"
  sela-100: "#ffe6d5"
  sela-200: "#ffd0b3"
  sela-500: "#ff7c32"
  sela-700: "#c9500a"
  sela-800: "#a33f06"
  daun-100: "#e8eee7"
  tanah-100: "#fbeee7"
  clay-700: "#96401f"
  clay-800: "#7a3316"
  print-black: "#000000"
typography:
  display:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 1.1
  metric-xl:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.05
  metric-lg:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.05
  headline:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  heading-md:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.25
  heading-sm:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
    lineHeight: 1.25
  heading-xs:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 800
    lineHeight: 1.3
  subtitle:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 800
    lineHeight: 1.3
  title:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
  mono:
    fontFamily: "'Space Mono', ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 700
    lineHeight: 1.25
  caption:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  label:
    fontFamily: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.06em"
rounded:
  sm: "0.5rem"
  md: "0.625rem"
  lg: "0.875rem"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
components:
  button-primary:
    backgroundColor: "{colors.forest-900}"
    textColor: "{colors.cream-50}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 1rem"
  button-accent:
    backgroundColor: "{colors.sela-700}"
    textColor: "{colors.bersih-0}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 1rem"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.forest-900}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 0.875rem"
  card-surface:
    backgroundColor: "{colors.bersih-0}"
    rounded: "{rounded.lg}"
    padding: "0.875rem"
---

# Design System

## Overview

Nabawi Cafe & Resto pairs a **Persuade** public surface (Moroccan botanical hero and catalog) with **Operate** surfaces for table ordering (`/order`, `/order/profil`, `/order/invoice/[id]`) and staff operations (`/order/masuk`, `/order/kasir`, `/order/dapur`, `/order/pelayan`, `/order/admin`, `/superadmin`). Every Operate surface prioritizes daylight legibility, fast scanning, 44px+ touch ergonomics, and restrained color where accent orange (`sela`) signals price, urgency, or primary checkout action—never decoration.

## Colors

- **Brand & Navigation Chrome (`forest-950` / `forest-900`):** `#14231a` sidebar rail & kitchen dark canvas, `#1b3325` staff headers, primary buttons (`tombol-utama`), and active customer table badges.
- **Daylight Surfaces (`bersih` & `cream`):** `#fafafa` (`bersih-50`) and `#fffdf8` (`cream-50`) page grounds; `#ffffff` (`bersih-0`) elevated cards; `#f1f0ee` (`bersih-100`) input wells and secondary surfaces.
- **Warm Ink (`tinta`):** `#16130f` (`tinta-900`) primary text, `#4a443f` (`tinta-700`) secondary copy, `#6f665c` (`tinta-500`) captions/placeholders (minimum 4.5:1 on white and `#f1f0ee`). Note: `#2d264b` (`ink-900`) is reserved strictly for the public landing card (`/`) and must not bleed into Operate portals.
- **Semantic Accents:**
  - `sela-700` (`#c9500a`) & `sela-800` (`#a33f06`) for prices, checkout CTAs (`tombol-aksen`), and urgent payment states (`sela-50` / `sela-100` surfaces).
  - `daun-100` (`#e8eee7`) + `forest-700` (`#2f5a3c`) for settled/ready/active states.
  - `tanah-100` (`#fbeee7`) + `clay-800` (`#7a3316`) for errors, out-of-stock, and destructive warnings (never uncalibrated Tailwind `amber-*` or `red-*` where `sela`/`tanah` belongs).

## Typography

- **One sans family across Operate UI:** `Plus Jakarta Sans Variable` carries headings, labels, buttons, and descriptions; `Space Mono` is used strictly for order numbers, timestamps, and code-like identifiers.
- **Tabular numerals (`tabular-nums`):** Mandatory on all prices, cart totals, quantities, timers (`12 mnt`), stock quantities, and HPP margins.
- **Minimum size floors (Impeccable Craft Floor):**
  - Functional UI text (nav labels, badges, buttons, table cells, timestamps): **≥ 11px (`0.6875rem`)**. Zero `8px`, `9px`, or `10px` functional text.
  - Body, descriptions, and form helper copy: **≥ 12px (`0.75rem`)**, ideally `13px–14px` (`0.8125rem–0.875rem`).
- **Fixed `rem` scale** across Operate screens rather than fluid `clamp()` jumps.

## Layout

- **Customer Ordering (`/order`, `/order/profil`):** Single-column mobile-first (`max-w-[45rem]`). On viewports `< 640px`, category navigation uses a sticky horizontal scrollable pill bar above **full-width** menu cards (preventing narrow-column clipping); on `≥ 640px`, a clean left category rail pairs with full-width cards. Bottom navigation (`Beranda`, `Pesanan`, `Akun`) stays fixed with safe-area padding and sufficient bottom scroll clearance (`pb-44` when cart bar is visible).
- **Staff Portals (`/order/kasir`, `/order/admin`):** Persistent left `Sidebar` (`72px` icon rail `< 768px`, `232px` at `md:`, `256px` at `xl:`) + sticky `BilahStaf` top header + `min-w-0 flex-1` workspace.
- **Kitchen (`/order/dapur`):** High-contrast dark surface (`forest-950`) with three side-by-side status columns (`Baru`, `Diproses`, `Siap`) and high-contrast `cream-50` ticket cards.
- **Waiter (`/order/pelayan`):** Single-column `max-w-[34rem]` touch-first queue with full-width 48px delivery confirmation cards.

## Elevation & Depth

- Declare elevation once: `kartu` (`border-bersih-200` + subtle `0 1px 2px` / `0 8px 20px -12px` shadow) or `kartu-datar` (`border-bersih-200`, flat).
- Avoid nested cards inside cards and avoid decorative glass blur (`backdrop-blur` only on sticky headers/bottom bars over scrolling content).
- No one-sided accent stripes on rounded cards unless marking a genuine priority/urgency ticket cue on straight-edged tickets (`PortalDapur`, `PortalKasir` queue, `PortalPelayan` oldest order).

## Shapes

- Cards: `0.875rem` (`14px`) radius (`rounded-[0.875rem]`).
- Buttons & Inputs: `0.625rem` (`10px`) radius (`rounded-[0.625rem]`) with `2.75rem` (`44px`) minimum height.
- Filter chips & status pills: `rounded-full` (`9999px`).

## Components

- **Buttons:** Strictly three shared classes in `app/globals.css`: `tombol-utama`, `tombol-aksen`, `tombol-tenang` — all `min-h-11` (`44px`) on interactive touch screens, with clear `:hover`, `:active`, `:disabled`, and `:focus-visible` states.
- **Modals & Bottom Sheets:** Must include `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` key handler, and visible close affordance.
- **States:** Every data view explicitly implements loading skeletons (not bare text), instructional empty states with a primary recovery CTA, and honest error banners (`BilahKoneksi` with data age + retry).

## Do's and Don'ts

- **Do:** Keep `tabular-nums`, explicit `*` markers on required fields, and `-Rp20` negative sign placement before `Rp`.
- **Do:** Make `Cari menu` search globally across all categories with a single-tap `×` clear (`44×44px`) and reset button on empty results.
- **Don't:** Use `< 11px` functional text, `< 44px` tap targets on primary/stepper controls, undefined Tailwind tokens (`bg-clay-100`, `border-clay-300`), or dead-end bottom-nav tabs.
- **Don't:** Hide total fee calculations unexpectedly—label subtotal vs. final total clearly on sticky bars.

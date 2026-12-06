# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Dine-in Guests** (`/order?meja=...`, `/order/profil`, `/order/invoice/[id]`): Visitors seated at tables in an outdoor/semi-outdoor Moroccan riverside cafe using mobile phones (one-handed, variable outdoor signal, bright daylight) after scanning a table QR code.
- **Cashiers** (`/order/kasir`): Front-of-house staff working on tablets or laptops while standing, collecting cash payments (`Uang pas` / `Uang lebih`), verifying online payments, confirming paid orders into the kitchen queue, and tracking table bills.
- **Kitchen & Bar Staff** (`/order/dapur`): Staff cooking and preparing drinks at stations, scanning tickets from a shared screen ~2 meters away under kitchen glare and marking items out of stock when depleted.
- **Waiters** (`/order/pelayan`): Floor staff moving between kitchen pass and tables carrying trays, checking ready orders one-handed, and confirming delivery.
- **Admin / Owner** (`/order/admin`): Managers configuring menu items, pricing, availability, recipe ingredients, stock ledger, HPP/profit reports, service/tax rules, operating hours, and table QR codes.
- **Superadmin** (`/superadmin`): Owner account managing internal staff accounts, role assignments, and customer lists.

## Product Purpose

Deliver a fast, reliable table QR ordering and restaurant operations system for **Nabawi Cafe & Resto** (Moroccan riverside cafe & resto), connecting customer self-ordering directly to payment verification, kitchen ticketing, waiter delivery, and ingredient-level HPP/inventory tracking.

## Positioning

- **Prepay-first operational clarity:** Orders are stored first, enter kitchen/cashier queues only after payment is settled (cash at counter or signed DOKU webhook), and unpaid orders auto-expire without leaving phantom kitchen work.
- **Ledger-driven stock & locked HPP:** Ingredient stock is computed from an immutable movement ledger (`gerakan_stok`) and deducted once at payment settlement with locked per-order cost (`hpp_pesanan`).
- **Low-bandwidth, high-glare resilience:** No heavy hero assets or JS bloat in operational portals; clear offline/stale-data alerts (`BilahKoneksi`) prevent staff from trusting frozen screens.

## Operating Context

- **Environment:** Outdoor riverside daylight for guests and waiters; bright kitchen glare for kitchen display; counter tablets for cashiers.
- **Devices:** Mobile phones (360–430px) for guests and waiters; tablets (portrait/landscape) and desktops for cashiers, kitchen, and admin.
- **Authentication:** Guests order immediately after scanning a table QR without OTP or account signup (bound to device session `nabawi-sesi-order`). Staff and Superadmin portals require Supabase Auth login (`/order/masuk`).

## Capabilities and Constraints

- Deployed on **Cloudflare Workers** (`@opennextjs/cloudflare`) backed by **Supabase Postgres**.
- Menu items without recipes are excluded from public ordering (`ambilMenuDijual`).
- Customer-facing routes (`/order`, `/order/profil`, `/order/invoice/[id]`) and all internal portals are marked `robots: noindex, nofollow`.
- Single-option item variant rules (`periksaPilihan`) enforce choosing one option when `pilihan` is configured; temperature variants (`Panas` / `Dingin`) must be selectable whenever offered.
- Printer-safe 80mm receipt/invoice printing (`data-invoice` print styles in `app/globals.css`).

## Brand Commitments

- **Name:** Nabawi Cafe & Resto
- **Typography:** Plus Jakarta Sans Variable + Space Mono (self-hosted via Fontsource, `tabular-nums` for all prices, quantities, timers, and stock figures).
- **Color Identity:** Moroccan forest green (`#14231a` / `#1b3325`), warm cream (`#fffdf8` / `#fbf3e2`), and terracotta/burnt orange (`#ff7c32` / `#c9500a` / `#b4502c`).
- **Assets:** `public/images/hero-bg.jpg`, `public/images/fitur-bg.jpg`, brand logo (`LogoNabawi`), and category vector icons (`IkonKategori`).

## Product Principles

1. **Zero dead-ends:** Every tab, button, and error state gives the user a working destination or recovery action.
2. **Task-first Operate density:** Staff portals prioritize immediate scanability, 44px+ touch accuracy, and unambiguous status transitions over decorative chrome.
3. **Honest state communication:** Loading skeletons, explicit empty states, and connection-age banners distinguish "loading", "empty", and "failed".
4. **Price & status transparency:** Guests see clear item prices, option requirements, subtotal vs. service/tax breakdown, and expiry rules before paying.

## Accessibility & Inclusion

- Minimum interactive touch target: `44px × 44px` (`min-h-11 min-w-11` / `size-11`).
- Minimum functional UI text size: `11px` (`0.6875rem`), body/data text `12px–14px` (`0.75rem–0.875rem`).
- High-contrast focus-visible outlines matched to light (`#9c3b06` / `#a33f06`) and dark (`#fbf3e2`) backgrounds.
- All dialogs/drawers expose `role="dialog"`, `aria-modal="true"`, and `Escape` dismissal; status indicators pair color with text/numbers for color-vision deficiency.

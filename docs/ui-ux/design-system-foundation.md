# Counter Web design-system foundation

This document records the semantic system and the concrete values observed in the read-only Figma/Galileo export at
`D:\karaoke webapp`. It remains visual guidance only; it cannot define business, API, database or authorization behavior.

## Confirmed requirements

### Semantic colors and room states

Provide semantic tokens for success, warning, danger, info, and neutral, plus room states `AVAILABLE`, `IN_USE`, `CLEANING`, and `MAINTENANCE`. Every state needs text/icon/shape support in addition to color.

### Typography

Define roles for page title, section title, body, label, helper/error, table data, and large money totals. Numeric columns need tabular alignment and must preserve decimal strings exactly as returned by the API.

### Layout tokens

Define spacing, radius, elevation, border, and focus-ring categories. Density must support a counter operator scanning multiple rooms and rows without sacrificing touch target size.

### Reusable primitives

The first system should cover buttons, links, text fields, select/date controls, tables, room cards, status badges, alerts, modal confirmation, toasts, skeleton/loading, empty state, Problem Details, and reconnecting banners. These are visual primitives; business behavior remains in Counter Web and the backend.

### Accessibility

- Keyboard navigation and visible focus are mandatory.
- Contrast must meet the chosen accessibility target.
- Do not use color alone to communicate room, payment, permission, or error state.
- Dialogs need a clear title, focus management, escape behavior where safe, and an explicit destructive/financial confirmation.
- Touch targets must be usable on the agreed tablet viewport.

### Formatting

- Money: show VND with clear grouping and a consistent currency label; preserve server strings and never use floating point.
- Identity numbers: display as decimal strings without scientific notation.
- Timestamps: show venue-local time with enough context to distinguish server time and business date.
- Dates: use business date for shift/report views; do not derive it from a later client timestamp.

## Resolved visual tokens

| Category    | Export reference used by production                                                    |
| ----------- | -------------------------------------------------------------------------------------- |
| Typography  | Inter UI; JetBrains Mono/tabular numerals                                              |
| Primary     | `#0052FF`; active `#003ECC`; light `#EFF4FF`                                           |
| Surfaces    | white canvas; `#F7F7F7` soft surface; dark sidebar accents                             |
| Status      | green success, blue info, purple cleaning, red danger, amber attention                 |
| Geometry    | 8px controls, 16px cards, 20px modal; thin `#DEE1E6` hairlines                         |
| Elevation   | restrained 1/4/8px shadows; no glassmorphism                                           |
| Layout      | 1440×900 and 1280×720 desktop; landscape tablet fallback                               |
| Interaction | visible focus ring, 44px primary inputs, explicit confirmation, compact sticky actions |

No export image/logo asset was copied because the export does not include license metadata. Browser contrast, focus,
motion and responsive acceptance remain `NOT_AVAILABLE` until visual UAT.

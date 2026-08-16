# Counter Web design-system foundation

This document defines semantic requirements and token categories, not approved visual values. Galileo AI/Figma should propose concrete values and the user must approve them before high-fidelity implementation.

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

## To decide in Galileo AI/Figma

- Brand/logo treatment.
- Color palette and light/dark mode.
- Typography family and numeric font.
- Radius/elevation character.
- Icon family.
- Table/card density and responsive breakpoints.
- Toast versus inline alert emphasis for command results.
- Print-preview visual treatment.

Do not place approved-looking hex values, brand names, or final component screenshots in this repository until the user approves the visual direction.

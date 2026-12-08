# Roamio Accessibility Audit (WCAG 2.2 AA)

## Summary of Implemented Improvements

1. **Modal Dialog Keyboard Focus Management & Restoration (`/src/hooks/useAccessibleDialog.ts`)**
   - Built `useAccessibleDialog(isOpen, onClose, dialogRef)` and wired it across all **8** modal dialogs in the application:
     - `Dashboard.tsx`: Create Trip dialog, Join Ongoing Trip dialog
     - `TripWorkspace.tsx`: Edit Trip Settings dialog
     - `RoutePlannerTab.tsx`: Add/Edit Stop dialog, Leg Details dialog
     - `ExpenseModal.tsx`: Quick Expense / Edit Expense dialog
     - `MembersTab.tsx`: Add Traveler dialog, Manage Member dialog
   - Each dialog now:
     - Moves initial keyboard focus into the dialog upon opening.
     - Traps `Tab` and `Shift+Tab` inside the modal while open.
     - Closes cleanly on `Escape`.
     - **Restores focus** to the triggering control when closed.

2. **Semantic HTML, Headings & Landmarks**
   - Skip navigation link (`Skip to main content` -> `#main-content`) present in `src/App.tsx`.
   - `<main id="main-content" tabIndex={-1}>` present across `LandingPage`, `Dashboard`, and `TripWorkspace`.
   - Fixed heading hierarchy violation in `LandingPage.tsx` (Chapter 4 heading changed from `<h3>` to `<h2>`) and updated modal titles in `TripWorkspace.tsx`, `RoutePlannerTab.tsx`, and `MembersTab.tsx` from `<h3>` to `<h2>`.
   - Tab navigation in `TripWorkspace.tsx` uses `role="tablist"`, `role="tab"`, and `aria-selected`.

3. **Forms, Live Regions & Visible Focus**
   - All form controls carry explicit `<label htmlFor="...">` or `aria-label` attributes.
   - Error banners use `role="alert"`; loading placeholders and split live-calculation totals use `role="status"` / `aria-live="polite"`.
   - Global `button/a/input/select/textarea:focus-visible` rule in `src/index.css` enforces a high-contrast `2px solid #fb923c` outline with `2px` offset.
   - Charts in `AnalyticsSettlementTab.tsx` are wrapped in labeled `role="region"` containers (`aria-label`).
   - Reduced-motion media query (`@media (prefers-reduced-motion: reduce)`) disables scroll animations and orb/route keyframes in `src/index.css`.

## Remaining Browser Verification Required
- Because no headless browser/Playwright binary is installed in this container, automated axe-core DOM scans and live screen-reader/mobile viewport sweeps should be executed in Chrome/Playwright outside the container.

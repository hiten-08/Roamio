# Roamio Deployment Checklist

## Pre-Deployment Verification
- [x] `npm test` (Vitest unit, API security, property-based ledger, and static rules tests: `39 passed`, `11 skipped` pending Java emulator)
- [x] `npm run lint` (`tsc --noEmit`: 0 TypeScript errors)
- [x] `npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`: 0 errors, 0 warnings)
- [x] `npm run build` (`vite build`: 0 warnings, all JS chunks < 500 kB)
- [x] Hardened `firestore.rules` deployed to Firebase project `driven-overview-bc43l` via `DeployRules` RPC
- [x] `.env` excluded via `.gitignore`; `.env.example` contains placeholders only; zero committed private keys

## Required Production Environment & Manual Actions
1. **Set Server Environment Variables:**
   - `NODE_ENV=production`
   - `PORT=3000` (or hosting platform assigned port)
   - `GEMINI_API_KEY=<server-side Gemini API key>` (if omitted, AI endpoints safely return HTTP `503`)
2. **Verify Firebase Authentication Authorized Domains:**
   - Ensure the production hosting domain is added under **Firebase Console → Authentication → Settings → Authorized domains** for Google Sign-In popups.
3. **Execute Emulator Security Suite (Requires Java 17+):**
   - Run `firebase emulators:exec --only firestore "npm run test:rules"` outside the container to execute all `11` tests in `firestore.rules.test.ts`.
4. **Run End-to-End Browser & Accessibility Sweep:**
   - Test Google Sign-In, trip creation, `?join=CODE` invite redemption, expense editing, settlement locking, CSV/print export, and keyboard-only modal Tab navigation across desktop (`1440px`) and mobile (`390px`) viewports.
5. **AI Studio Metadata Name (Platform Constraint):**
   - `metadata.json` preserves `"name": "TripSplit"` per platform constraint (do not rename after first turn), whereas all user-facing UI, HTML `<title>`, `package.json`, server health endpoint, and exports are branded **Roamio**. Update `metadata.json` manually only if moving outside the AI Studio build constraint.
6. **Start Production Server:**
   - Run `npm run build && npm start` (`node server.ts`). Verify `GET /api/health` returns `{"ok":true,"service":"roamio-server"}`.

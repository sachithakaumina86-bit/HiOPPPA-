# HI OPPA Packaging Materials – Isolated Firestore Rules Emulator Harness

This directory is an **isolated temporary test harness** for verifying `../firestore.rules` (Phases 01–04) without modifying the main app's `package.json`, `firebase-applet-config.json`, or production Firestore data.

## Prerequisites (Local Machine)
- Node.js 20+
- Java JRE/JDK 21+ (`java -version`) — required by the Firebase Firestore Emulator JAR
- Firebase CLI (`firebase --version`)

## Execute Tests Locally
```bash
cd emulator-tests
npm install
npm run test:rules
```

The `test:rules` script executes:
```bash
firebase emulators:exec --config firebase.emulator.json --project gen-lang-client-0373530500 --only firestore "node --test packaging-rules.emulator.test.mjs"
```

## Notes
- **Report export permission (`packagingMaterials.export`):** Exports are generated client-side from already-permitted Firestore reads (`lib/packaging-report-export.ts` & `PackagingReportsPanel.tsx`), not via a separate Firestore collection. Export gating is enforced by RBAC unit tests (`lib/__tests__/packaging-phase4.test.ts`) and UI gating.
- **Transaction access-call boundary:** The last test logs actual emulator outcomes for reversing **1**, **8**, and **9** distinct packaging materials in a single atomic batch against Firestore's 20-document-access-call limit.
- **Cleanup:** Delete `/emulator-tests` once local emulator verification is complete if you do not want to keep the harness in the repository.

# HI OPPA Phase 2 Security Specification & Threat Model

## 1. Core Data & Access Invariants
1. **Owner Identity Binding**: Full administrative, financial, corporate configuration, user provisioning, and complete audit read privileges are cryptographically bound to the verified Owner UID and `hioppa.lk@gmail.com`.
2. **Zero Self-Role Escalation**: A Director can NEVER list all `directorProfiles`, create a `directorProfiles` document, edit their own `permissions` or `active` flag, or promote themselves to `'owner'`. Only the Owner can write `directorProfiles/{uid}`.
3. **Owner-Only Governance Lock**: `finance` (`expenses`, `payments`, `salesTransactions` reads), `users` (`directorProfiles` writes), `businessSettings`, and `auditLogs` (reads) are unconditionally denied to Directors in both Next.js guards and `firestore.rules`.
4. **Immediate Revocation on Starter Tier**: Setting `directorProfiles/{uid}.active = false` synchronously blocks Director login at `/api/admin/verify` and immediately terminates all Firestore reads/writes via `hasActiveDirectorProfile()`.
5. **Server-Side Checkout & Pricing Integrity**: Client-submitted prices, discounts, shipping fees, and subtotals are discarded. `/api/orders/validate` recomputes totals from authoritative Firestore catalog items, active published offers, shipping rules, and coupon records, and public order creation is restricted to `orderStatus: 'pending'` and `source: 'website'`.
6. **Input Sanitization & Secret Isolation**: Phone numbers, emails, text inputs, filenames, and CSV exports are strictly validated/sanitized; Owner UIDs and server configuration never render in dashboard UIs or public responses.

## 2. The "Dirty Dozen" Attack Payloads (All Enforced as PERMISSION_DENIED / HTTP 401-403)
1. **Self-Role Escalation**: Director sends `updateDoc(doc(db, 'directorProfiles', myUid), { role: 'owner' })` -> Denied (`update` on `directorProfiles` requires `isOwner()`).
2. **Self-Permission Tampering**: Director sends `updateDoc(doc(db, 'directorProfiles', myUid), { 'permissions.finance.view': true })` -> Denied (`isOwner()` + module allowlist block).
3. **Deactivated Director Access**: Deactivated Director (`active: false`) replays cached ID token against Firestore or `/api/admin/verify` -> Denied (403 `/api/admin/verify` + `hasActiveDirectorProfile()` false).
4. **Director Finance Exfiltration**: Active Director queries `expenses` or `payments` or `salesTransactions` -> Denied (`isOwner()` only).
5. **Director Audit Log Tampering/Deletion**: Director attempts `getDocs(collection(db, 'auditLogs'))` or `deleteDoc(doc(db, 'auditLogs', id))` -> Denied (`update, delete: if false`, `read: if isOwner()`).
6. **Director Spoofing Owner Actor Role in Audit Log**: Director inserts `auditLogs` doc with `actorRole: 'owner'` or foreign `actorUid` -> Denied (`actorUid == request.auth.uid` and `actorRole == 'director'`).
7. **Director Mutating Business Settings**: Director writes `businessSettings/main` -> Denied (`isOwner()` only).
8. **Director Listing Other Users' Profiles**: Director runs `getDocs(collection(db, 'directorProfiles'))` -> Denied (`list: if isOwner()`).
9. **Unauthenticated Order Status Tampering**: Visitor creates `orders/{id}` with `orderStatus: 'delivered'` or `source: 'manual'` -> Denied (public create requires `orderStatus == 'pending' && source == 'website'`).
10. **Coupon Enumeration Scraping**: Public visitor calls `getDocs(collection(db, 'coupons'))` -> Denied (`list` restricted to Owner or permitted Director; public checkout uses single-code `get`).
11. **Forged Verify Payload / Missing Token**: Attacker posts `{ role: 'owner', authorized: true }` without valid Firebase Bearer/ID token to `/api/admin/verify` or `/api/admin/upload` -> Rejected HTTP 401.
12. **Client Price / Negative Quantity / Formula CSV Poisoning**: Checkout request submits `{ quantity: -5, unitPrice: 1 }` or spreadsheet formula `=CMD|...` -> Rejected HTTP 400 by `/api/orders/validate` and neutralized by `escapeCsvCell` on exports.

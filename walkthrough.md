# Security Summary

**Reviewed Files**: 22 core application, API, service, and security-rules files across Public Storefront, Website CMS (`/admin`), Owner Workspace (`/owner`), and Director Workspace (`/director`).
**Issues Resolved**: 6 verified Phase 4 defects & hardening items resolved in code and deployed `firestore.rules`.

This report summarizes the security audit, Role-Based Access Control (RBAC), and Phase 4 production-readiness stabilization across the HI OPPA e-commerce storefront and internal management workspaces.

### Issues Resolved (Phase 4 Audit & Stabilization)
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Offer Query Failure | `app/api/orders/validate/route.ts` | 147 | Unfiltered `GET /offers` REST call failed with `HTTP 403` under status-gated rules, silently dropping published promotions at checkout. | High | Fixed | Switched to Firestore `:runQuery` filtering `status == 'published'` and `active == true`, plus date-window verification (`isOfferCurrentlyActive`). |
| Coupon Validation & Checkout Wiring | `app/api/orders/validate/route.ts`, `app/checkout/page.tsx` | 219, 179 | Checkout had no promo-code redemption UI and invalid/expired coupons failed silently (`discount: 0`). | Medium | Fixed | Added Checkout promo code Apply/Remove UI backed by `previewCouponOnly: true`, returning explicit HTTP `400` errors on invalid, expired, depleted, or below-minimum codes. |
| Atomic Order / Warehouse / Returns Integrity | `lib/management-service.ts` | 741, 1089, 1485, 1694 | Manual order confirmation, dispatch status changes, PO receiving, and return restocking used separate writes and `.catch(() => {})`, risking negative/double-deducted stock or fabricated PO retail prices. | High | Fixed | Consolidated stock validation, deduction/restock, `stockDeducted` idempotency tracking, order/return/PO saves, and `stockMovements` audit logs into atomic `runTransaction` blocks and removed retail price auto-markup fabrication. |
| JSON-LD Script Encoding & Safe Error Boundary | `app/page.tsx`, `app/product/[slug]/page.tsx`, `components/ErrorBoundary.tsx` | 150, 94, 43 | JSON-LD `<script>` strings were serialized without escaping `<`, and `ErrorBoundary` parsed/rendered raw Firestore error JSON paths. | Medium | Fixed | Escaped `<` as `\u003c` in JSON-LD script blocks and replaced raw path/operation rendering in `ErrorBoundary` with generic safe user guidance. |
| Unbounded Real-Time Listeners | `lib/cms-service.ts`, `lib/director-provisioning.ts` | 124, 30 | Collection listeners attached without `limit(...)`, risking unnecessary read-quota consumption. | Low | Fixed | Added bounded query `limit(...)` constraints to `subscribeAdminCollection` (`250`) and `subscribeDirectorProfiles` (`100`). |
| Revenue vs Pipeline Accounting | `lib/analytics-utils.ts`, `components/management/*` | 135 | `pending` through `shipped` pipeline orders were counted inside recognized gross revenue and gross profit, and refunded returns were excluded from profit summaries. | Medium | Fixed | Separated `Delivered Revenue (Recognized)` from `Active Order Pipeline`, deducted `refunded` returns, and restricted COGS/Gross Profit strictly to delivered orders. |

### Safeguards Verified

## 1. Authentication & Role-Based Access Control (Option 2 – AI Studio Starter Tier Architecture)

Because this project runs on an AI Studio Google-hosted Starter Tier Firebase project without custom Cloud Billing or IAM permissions for server-side Firebase Admin SDK user management (`setCustomUserClaims()` or server-side `createUser()`/`deleteUser()`), RBAC is enforced through signed tokens and Firestore rules without relying on client-controlled role fields:

1. **Pinned Owner Identity & Fail-Closed Server Verification (`/lib/verify-owner-token.ts`, `/app/api/admin/verify/route.ts`)**:
   - Every call to `/api/admin/verify` or `/api/admin/upload` requires an `Authorization: Bearer <idToken>` header verified cryptographically against Firebase's public JWKS certificates (RS256 signature, issuer, audience matching `gen-lang-client-0373530500`, and token expiry) and cross-checked with Identity Toolkit `accounts:lookup`.
   - Owner access is pinned strictly on the server and in `firestore.rules` to the verified Owner UID and `hioppa.lk@gmail.com`.
   - Director access is verified fail-closed by querying `directorProfiles/{uid}` using the caller's own Firebase ID token via Firestore REST API (`role === 'director'`, `active === true`, matching token email, and locked Owner-only permissions stripped). No request body role flags or local storage values are trusted.

2. **Route & UI Protection (`/components/admin/AdminGuard.tsx`, `/lib/admin-auth.tsx`)**:
   - `AdminGuard` protects Website CMS (`/admin/*`), `OwnerGuard` restricts `/owner/*` strictly to the verified Owner, and `DirectorGuard` restricts `/director/*` to active Directors or the Owner.
   - `PermissionGuard` inside `ManagementWorkspacePage` enforces module- and action-level permissions (`view`, `create`, `edit`, `delete`, `approve`, `export`) and permanently denies `finance`, `users`, `businessSettings`, and `auditLogs` for all Director sessions.

3. **Zero Privilege Escalation & Honest Starter Tier Account Lifecycle (`/lib/director-provisioning.ts`, `firestore.rules`)**:
   - `directorProfiles/{uid}` can only be created, updated, or deleted by the verified Owner (`isOwner()`). `firestore.rules` explicitly enforces `data.role == 'director'` and locks `permissions.finance.view == false`, `permissions.users.view == false`, `permissions.businessSettings.view == false`, and `permissions.auditLogs.view == false` on every write.
   - Directors can read only their own `directorProfiles/{uid}` document and cannot edit or delete any `directorProfiles` document, preventing self-promotion.
   - Director Email/Password accounts are provisioned via a secondary in-memory Firebase Auth client (`hioppa-director-provisioner` with `inMemoryPersistence`) so creating a Director does not displace the Owner's active session. Deactivation immediately blocks Director workspace login, Firestore reads/writes, and API verification. (Permanent deletion of a Firebase Auth credential requires Firebase Console → Authentication → Users or upgrading to Blaze + IAM for Admin SDK `deleteUser()`.)

## 2. Secrets, Credentials & Private Identifiers

- Audited client components and pages to ensure private keys and tokens never appear in client bundles. The Owner Firebase UID is used strictly inside internal verification rules (`firestore.rules` and `verify-owner-token.ts`) and was verified absent from all rendered UI code (`app/`, `components/`) and live HTML responses.
- Public environment variables are limited to standard browser-public configuration, while upload/verification handlers validate bearer tokens on the server.

## 3. Input Validation, Media Upload Safety & Output Sanitization

- Added strict validators and sanitizers in `/lib/security.ts` (`sanitizePlainText`, `sanitizeSingleLine`, `sanitizePhone`, `isValidEmail`, `isValidPhone`, `isSafeHref`, `toSafeHref`, `isSafeAssetUrl`, `containsMarkupSignature`, `hasAllowedMediaMagicBytes`) across checkout, contact inquiry, newsletter intake, contact number settings, inventory adjustments, suppliers, returns, coupons, and director management.
- `/app/api/admin/upload` requires an authenticated Owner token, inspects magic bytes rather than trusting MIME extensions alone, blocks SVG/HTML/XML script uploads (`containsMarkupSignature`), and bounds image/video payload sizes.
- `/app/api/image-proxy` enforces protocol (`http`/`https`), port (`80`/`443`), DNS-resolved IP filtering (blocking loopback `127.0.0.1`/`localhost`, RFC1918 private ranges, link-local metadata `169.254.169.254`, and IPv6 ULA/link-local targets), MIME/magic-byte checks, redirect limits (`<= 3`), and payload limits (`<= 8 MB`) to prevent server-side request forgery (public external HTTPS image URLs remain reachable when requested by authorized preview tooling).
- JSON-LD metadata scripts in `/app/page.tsx` and `/app/product/[slug]/page.tsx` escape `<` characters (`\u003c`), and CSV exports apply spreadsheet formula neutralization (`exportToSafeCsv`).

## 4. Data Integrity, Anti-Tampering & Firestore Security Rules (`/firestore.rules`)

- **Checkout & Pricing Integrity (`/app/api/orders/validate/route.ts`)**: All cart line prices, active promotional offers, coupon discounts, and islandwide shipping rates are computed server-side from published Firestore documents. Tampered client `unitPrice`, subtotal, total, negative quantities, or over-limit quantities are ignored or rejected with `HTTP 400`.
- **Hardened Shared Database Rules (`/firestore.rules`, deployed to `ai-studio-8f2cd0a3-df2d-4abc-bd43-d50d0c9282cf`)**:
  - Public visitors have status-gated (`status == 'published'`) or singleton (`docId == 'main'`) read access to storefront content, single-code `get` lookup for coupon validation (with bulk `list` restricted), and schema-validated `orders` creation locked to `orderStatus == 'pending' && source == 'website'`.
  - Operational collections (`orders` updates/reads, `inventory`, `stockMovements`, `suppliers`, `purchaseOrders`, `customers`, `returns`, `coupons` management, `notifications`) require either Owner authentication or an active Director profile with matching module permissions, with immutable `createdAt` timestamps and locked `unitCostLkr` fields on Director stock mutations.
  - Owner-only financial and administrative collections (`directorProfiles` writes, `expenses`, `payments`, `salesTransactions` reads, `businessSettings`, `auditLogs` reads, `activityLogs`, `adminUsers`, `workspaceAccess`) are strictly restricted to `isOwner()`. `auditLogs`, `activityLogs`, and `stockMovements` are append-only (`update, delete: if false`).
  - HTTP security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) are applied via `next.config.ts`.

## 5. Safe Error Handling & Dependency Audit

- Database and authentication errors in `/lib/firebase.ts`, `/lib/security.ts`, `/components/ErrorBoundary.tsx`, Website CMS pages, Owner Workspace modules, and Director Workspace modules are mapped to plain, generic messages without exposing raw stack traces, document paths, or internal diagnostics.
- `bun audit` completed with 32 transitive advisory findings inside upstream packages (`firebase`/`firebase-admin` -> `@grpc/grpc-js` / `websocket-driver`, `eslint` -> `minimatch`, `@tailwindcss/postcss` -> `postcss` / `tar`, `postcss-selector-parser`), and zero application-owned secret leaks.

## PoC Verification

All checks below were executed after finalizing Phase 4 code edits, deploying updated `firestore.rules`, and restarting the Next.js server:

1. **ESLint (including `@firebase/eslint-plugin-security-rules`) & TypeScript Check**:
   - `bun run lint && npx tsc --noEmit && bunx eslint firestore.rules` exited `0` (`0` errors across TypeScript, Next.js ESLint rules, and `firestore.rules`).
   - Verified zero references to the internal Owner UID across `app/`, `components/`, and live rendered HTML routes (`/`, `/admin/login`, `/owner/login`, `/director/login`, `/dashboard-selection`).

2. **Route Availability & Security Headers (`http://127.0.0.1:3000`)**:
   - Verified `HTTP 200` across `/`, `/shop`, `/checkout`, `/contact`, `/about`, `/track-order`, `/search`, `/wishlist`, `/dashboard-selection`, `/admin/login`, `/owner/login`, `/owner`, `/owner/coordination`, `/director/login`, and `/director`.
   - Verified `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

3. **Unauthenticated & Forged-Authority API Rejection**:
   - `GET /api/admin/verify` -> `HTTP 405`.
   - `POST /api/admin/verify` with empty payload -> `HTTP 401`.
   - `POST /api/admin/verify` with forged `{ "role": "owner", "authorized": true }` -> `HTTP 401`.
   - `POST /api/admin/upload` without Bearer token -> `HTTP 401`.
   - `POST /api/contact` and `POST /api/newsletter` with malformed emails -> `HTTP 400`.
   - `GET /api/image-proxy` targeting `http://127.0.0.1:3000/`, `http://169.254.169.254/latest/meta-data/`, and `http://localhost/` -> blocked with `HTTP 403`.

4. **Checkout Price Anti-Tampering, Coupon Preview Rejection & Quantity Bounds**:
   - `POST /api/orders/validate` with `previewCouponOnly: true` and nonexistent coupon `"FAKECODE"` -> rejected with `HTTP 400` (`Promo code "FAKECODE" is invalid or inactive.`).
   - `POST /api/orders/validate` for `hotdak-original-spicy-chicken` with forged `unitPrice: 1` and `<script>alert(1)</script>` in `customerName`: server ignored client `unitPrice`, computed canonical `unitPrice: 510`, `shippingFee: 450`, `total: 960`, and stripped HTML angle brackets (`Test scriptalert(1)/script`) -> `HTTP 200`.
   - `POST /api/orders/validate` with negative quantity (`-2`) or over-limit quantity (`55`) -> rejected with `HTTP 400`.

5. **Live Deployed Firestore Rule Enforcement**:
   - Unauthenticated `GET` queries on `/offers`, `/orders`, `/directorProfiles`, `/expenses`, `/payments`, `/auditLogs`, `/businessSettings`, and `/adminUsers` all returned `HTTP 403`.
   - Public `:runQuery` for published `offers` and public `GET /websiteSettings/main` both returned `HTTP 200`.

## Final Pre-Launch Verification Summary

An independent static, runtime, security, and live-rule audit across the four HI OPPA workspaces (Public Storefront, `/admin` Website CMS, `/owner` Owner Workspace, `/director` Director Workspace) confirmed the following state prior to launch:

### Verified Passing Checks
- **Code Quality & Rules Linting**: `bun run lint`, `npx tsc --noEmit`, and `bunx eslint firestore.rules` all exited `0` (`0` errors; `5` non-blocking lint warnings for `@next/next/no-img-element` on the three login pages, `@next/next/no-page-custom-font` in `app/layout.tsx`, and `@firebase/security-rules/no-open-reads` on `storage.rules`).
- **Route & Header Coverage (`http://127.0.0.1:3000`)**: Verified `HTTP 200` responses across public storefront routes, `/dashboard-selection`, `/admin*`, `/owner*`, `/director*`, legacy alias redirects (`/owner-dashboard`, `/director-dashboard`), and key visual assets (`/assets/aistudio/hi-oppa-logo_a658686b.png`, `/assets/aistudio/HETL-logo_464041b0.png`, `/assets/hero-korean-campaign.mp4`). Confirmed `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` headers are served.
- **No Exposed UI Owner UID or Private Env Leaks**: Verified no workspace page, login screen, or server-rendered HTML document displays or leaks the Owner Firebase UID or `.env` secrets (only `.env.example` exists on disk).
- **Live Server API Enforcement**:
  - `POST /api/admin/verify` and `POST /api/admin/upload` reject missing or forged tokens with `HTTP 401`/`403`.
  - `POST /api/orders/validate` computes authoritative prices, shipping, and coupon rejections on the server (forged `unitPrice: 1` for `hotdak-original-spicy-chicken` returned `HTTP 200` with canonical `unitPrice: 510`, `subtotal: 1020`, `shippingFee: 450`, `total: 1470`; nonexistent/unpublished items rejected with `HTTP 400`).
  - `POST /api/contact` strips angle-bracket HTML payloads; `GET /api/image-proxy` blocks private/metadata IPs (`HTTP 403`); `GET /api/media/..%2Fsecret` rejects path traversal (`HTTP 400`).
- **Live Firestore Security Rules (`ai-studio-8f2cd0a3-df2d-4abc-bd43-d50d0c9282cf`)**: Unauthenticated `list` requests across 23 sensitive collections (including `adminUsers`, `directorProfiles`, `workspaceAccess`, `orders`, `inventory`, `stockMovements`, `suppliers`, `purchaseOrders`, `returns`, `customers`, `auditLogs`, `activityLogs`, `contentRequests`, `businessSettings`, `expenses`, `payments`, `salesTransactions`, `notifications`, `contact_messages`, `newsletter_subscribers`, and `coupons`) and unauthenticated tampered writes (`directorProfiles`, `websiteSettings/main`, `orders`) all returned `HTTP 403`.

### Remaining Findings & Boundaries
1. **Owner UID Present in Client Bundle Constant**: While absent from all rendered UI/DOM/HTML, `OWNER_FIREBASE_UID` is exported from `lib/cms-defaults.ts` and imported in `lib/admin-auth.tsx`, causing webpack to bundle the constant into client JS chunks.
2. **Static Contact Fallback & Legal Name Consistency**: Live Firestore `contactSettings/main` holds three distinct contact numbers (`077 084 7071`, `+82 10-4075-2996`, `+94 77 084 7071`), whereas the static `COMPANY_INFO` code fallback in `lib/catalog.ts` still defaults both `companyHotline` and `koreanOwnerPhone` to `+94 77 084 7071`. Company entity wording uses `HANGUK ECO TRADE LANKA (PVT) LIMITED` / `(PVT) LTD` rather than `PRIVATE LIMITED`.
3. **API Rate Limiting & Content-Security-Policy**: Public endpoints (`/api/orders/validate`, `/api/contact`, `/api/newsletter`, `/api/image-proxy`, `/api/admin/verify`) do not implement request throttling, and `CSP`/`X-Frame-Options` headers are absent (`X-Frame-Options` is omitted intentionally for iFrame preview compatibility).
4. **Director Deactivation Session Handling**: Deactivating a Director immediately blocks API token verification and Firestore access via `firestore.rules`, though open browser tabs without refresh rely on Firestore permission rejection rather than a real-time `onSnapshot` session sign-out listener, and legacy `workspaceAccess/director` is not cleaned up automatically.
5. **External & Manual Verification Scope**: Authenticated end-to-end browser UI clicks/workflows (Owner CRUD, Director login/deactivation/content requests, responsive viewport checks), Firebase Storage rules deployment (`storage.rules`), production Google OAuth / Authorized Domains checks, and Blaze Billing / IAM configuration could not be executed automatically in this verification environment and remain manual pre-launch steps.



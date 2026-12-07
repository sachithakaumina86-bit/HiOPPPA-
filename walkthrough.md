# Security Summary

This report summarizes the security audit and Phase 2 Role-Based Access Control (RBAC) hardening completed across the HI OPPA e-commerce storefront, the Website CMS (`/admin`), the Owner Workspace (`/owner`), and the Director Workspace (`/director`).

## 1. Authentication & Role-Based Access Control (Option 2 – AI Studio Starter Tier Architecture)

Because this project runs on an AI Studio Google-hosted Starter Tier Firebase project without custom Cloud Billing or IAM permissions for server-side Firebase Admin SDK user management (`setCustomUserClaims()` or server-side `createUser()`/`deleteUser()`), RBAC is genuinely enforced without relying on client-controlled role fields or Admin SDK stubs:

1. **Pinned Owner Identity & Fail-Closed Server Verification (`/lib/verify-owner-token.ts`, `/app/api/admin/verify/route.ts`)**:
   - Every call to `/api/admin/verify` or `/api/admin/upload` requires an `Authorization: Bearer <idToken>` header verified cryptographically against Firebase's public JWKS certificates (RS256 signature, issuer, audience matching `gen-lang-client-0373530500`, and token expiry) and cross-checked with the Identity Toolkit `accounts:lookup` endpoint.
   - Owner access is pinned strictly on the server and in `firestore.rules` to the verified Owner UID and `hioppa.lk@gmail.com`.
   - Director access is verified fail-closed by querying `directorProfiles/{uid}` using the caller's own Firebase ID token via Firestore REST API (`role === 'director'`, `active === true`, matching token email, and locked Owner-only permissions stripped). No request body role flags or local storage values are trusted.

2. **Route & UI Protection (`/components/admin/AdminGuard.tsx`, `/lib/admin-auth.tsx`)**:
   - `AdminGuard` protects Website CMS (`/admin/*`), `OwnerGuard` restricts `/owner/*` strictly to the verified Owner, and `DirectorGuard` restricts `/director/*` to active Directors or the Owner.
   - `PermissionGuard` inside `ManagementWorkspacePage` enforces module- and action-level permissions (`view`, `create`, `edit`, `delete`, `approve`, `export`) and permanently denies `finance`, `users`, `businessSettings`, and `auditLogs` for all Director sessions.

3. **Zero Privilege Escalation & Honest Starter Tier Account Lifecycle (`/lib/director-provisioning.ts`, `firestore.rules`)**:
   - `directorProfiles/{uid}` can only be created, updated, or deleted by the verified Owner (`isOwner()`). `firestore.rules` explicitly enforces `data.role == 'director'` and locks `permissions.finance.view == false`, `permissions.users.view == false`, `permissions.businessSettings.view == false`, and `permissions.auditLogs.view == false` on every write.
   - Directors can read only their own `directorProfiles/{uid}` document and cannot edit or delete any `directorProfiles` document, preventing self-promotion.
   - Director Email/Password accounts are provisioned via a secondary in-memory Firebase Auth client (`hioppa-director-provisioner` with `inMemoryPersistence`) so creating a Director does not displace the Owner's active session. Deactivation immediately blocks Director workspace login, Firestore reads/writes, and API verification. (Permanent removal of a Firebase Auth user requires either the Firebase Console → Authentication → Users or upgrading to Blaze + IAM for Admin SDK `deleteUser()`.)

## 2. Secrets, Credentials & Private Identifiers

- Audited client components and pages to ensure private keys and tokens never appear in client bundles. The Owner Firebase UID is used strictly inside internal verification rules (`firestore.rules` and `verify-owner-token.ts`) and was verified absent from all rendered UI code (`app/` and `components/`).
- Public environment variables are limited to standard browser-public configuration, while upload/verification handlers validate bearer tokens on the server.

## 3. Input Validation, Media Upload Safety & Output Sanitization

- Added strict validators and sanitizers in `/lib/security.ts` (`sanitizePlainText`, `sanitizeSingleLine`, `sanitizePhone`, `isValidEmail`, `isValidPhone`, `isSafeHref`, `toSafeHref`, `isSafeAssetUrl`, `containsMarkupSignature`, `hasAllowedMediaMagicBytes`) across checkout, contact inquiry, newsletter intake, contact number settings, inventory adjustments, suppliers, returns, coupons, and director management.
- `/app/api/admin/upload` requires an authenticated Owner token, inspects magic bytes rather than trusting MIME extensions alone, blocks SVG/HTML/XML script uploads (`containsMarkupSignature`), and bounds image/video payload sizes.
- External URLs, social links, navigation destinations, and store images pass through `toSafeHref` and `isSafeAssetUrl` to prevent `javascript:` or unsafe URI injection.
- CSV exports in the management workspaces apply spreadsheet formula neutralization (`exportToSafeCsv`).

## 4. Data Integrity, Anti-Tampering & Firestore Security Rules (`/firestore.rules`)

- **Checkout & Pricing Integrity (`/app/api/orders/validate/route.ts`)**: All cart line prices, active promotional offers, coupon discounts, and islandwide shipping rates are computed server-side from published Firestore documents. Tampered client `unitPrice`, subtotal, total, negative quantities, or over-limit quantities are ignored or rejected with `HTTP 400`.
- **Hardened Shared Database Rules (`/firestore.rules`, deployed to `ai-studio-8f2cd0a3-df2d-4abc-bd43-d50d0c9282cf`)**:
  - Public visitors have status-gated (`status == 'published'`) or singleton (`docId == 'main'`) read access to storefront content, single-code `get` lookup for coupon validation (with bulk `list` restricted), and schema-validated `orders` creation locked to `orderStatus == 'pending' && source == 'website'`.
  - Operational collections (`orders` updates/reads, `inventory`, `stockMovements`, `suppliers`, `purchaseOrders`, `customers`, `returns`, `coupons` management, `notifications`) require either Owner authentication or an active Director profile with matching module permissions.
  - Owner-only financial and administrative collections (`directorProfiles` writes, `expenses`, `payments`, `salesTransactions` reads, `businessSettings`, `auditLogs` reads, `activityLogs`, `adminUsers`, `workspaceAccess`) are strictly restricted to `isOwner()`. `auditLogs`, `activityLogs`, and `stockMovements` are append-only (`update, delete: if false`).
  - HTTP security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) are applied via `next.config.ts`.

## 5. Safe Error Handling

- Database and authentication errors in `/lib/firebase.ts`, `/lib/security.ts` (`toSafeUserMessage`), Website CMS pages, Owner Workspace modules, and Director Workspace modules are mapped to plain, generic messages without exposing raw stack traces or internal authentication diagnostics to end users.

## PoC Verification

All checks below were executed after finalizing the code, deploying `firestore.rules`, and restarting the Next.js server:

1. **ESLint (including `@firebase/eslint-plugin-security-rules`) & TypeScript Check**:
   - `bun run lint && npx tsc --noEmit` completed with exit code `0` (`0` errors across TypeScript, Next.js ESLint rules, and `firestore.rules`).
   - Verified zero UI references to internal Owner UID across `app/` and `components/`.

2. **Route Availability & Security Headers (`http://127.0.0.1:3000`)**:
   - Verified `HTTP 200` across `/`, `/shop`, `/dashboard-selection`, `/admin/login`, `/owner/login`, `/owner`, `/owner/users`, `/owner/finance`, `/director/login`, `/director`, and `/director/orders`.
   - Verified presence of `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

3. **Unauthenticated & Forged-Authority API Rejection**:
   - `POST /api/admin/verify` with empty payload -> `HTTP 401`.
   - `POST /api/admin/verify` with forged `{ "role": "owner", "authorized": true, "uid": "..." }` -> `HTTP 401`.
   - `POST /api/admin/upload` without Bearer token -> `HTTP 401`.
   - `POST /api/contact` with malformed email (`"bad"`) -> `HTTP 400`.

4. **Checkout Price Anti-Tampering, Quantity Bounds & Input Sanitization**:
   - `POST /api/orders/validate` for live Firestore product `hotdak-original-spicy-chicken` with forged `unitPrice: 1` and `<script>` tags in `customerName`: server ignored client `unitPrice`, computed canonical price `unitPrice: 510`, `shippingFee: 450`, `total: 960`, and stripped HTML angle brackets (`Test scriptUser/script`) -> `HTTP 200`.
   - `POST /api/orders/validate` with negative quantity (`-2`) -> rejected with `HTTP 400`.

5. **Live Deployed Firestore Rule Enforcement**:
   - Unauthenticated `list` queries on `/directorProfiles`, `/orders`, `/customers`, `/salesTransactions`, `/expenses`, `/payments`, `/auditLogs`, and `/businessSettings` all returned `HTTP 403`.
   - Unauthenticated `PATCH` on `/contactSettings/main` returned `HTTP 403`.
   - Public storefront read `GET /websiteSettings/main` returned `HTTP 200`.

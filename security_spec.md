# HI OPPA – Security Specification & Threat Model

## 1. Access Control Matrix

| Collection | Public / Visitor | Authorized Owner (`sanjeewakuma638@gmail.com` or `adminUsers/{uid}` with `role == 'owner'` and `active == true`) |
|---|---|---|
| `products`, `categories`, `brands`, `collections`, `offers`, `homepageSections`, `websitePolicies` | Read (`get`/`list`) **only when `status == 'published'`**; all writes denied | Full read (`draft`, `published`, `archived`) & validated write (`create`, `update`, `delete`) |
| `navigation/main`, `contactSettings/main`, `footerSettings/main`, `websiteSettings/main`, `seoSettings/main` | Read (`get` only on `'main'`); `list` & all writes denied | Full read (`get`, `list`) & validated write (`create`, `update`, `delete`) |
| `socialLinks` | Read (`get`/`list`) **only when `enabled == true`**; writes denied | Full read & validated write |
| `mediaLibrary` | `get` valid metadata ID (no directory `list`); writes denied | Full read (`get`, `list`) & validated write |
| `adminUsers` | Own UID `get` only; `list` and writes denied | Full read & validated write |
| `activityLogs` | Denied | Read & append-only `create`; `update` & `delete` permanently denied (`false`) |
| `newsletter_subscribers`, `contact_messages` | Validated `create` only; all reads, updates, and deletes denied (prevents subscriber/message PII harvesting) | Read, update, delete |

## 2. Core Invariants
1. **Default-Deny Catch-All**: Unmatched paths are explicitly rejected (`allow read, write: if false`).
2. **Owner-Only Authorization**: Every CMS mutation requires verified email (`request.auth.token.email_verified == true`) matching either the bootstrapped Owner identity (`sanjeewakuma638@gmail.com`) or an active `adminUsers/{uid}` document with `role == 'owner'`.
3. **Draft & Archive Isolation**: Public visitors cannot `get` or `list` documents where `status != 'published'`.
4. **No PII Exposure**: No customer login/account collections exist; public `newsletter_subscribers` and `contact_messages` allow write-only intake with strict field/size checks and no public reads.
5. **Immutable Audit Trail**: `activityLogs` enforces `actorUid == request.auth.uid`, `createdAt == request.time`, and disables `update`/`delete` for everyone.
6. **Zero DB Lookups in `list` Queries**: All `allow list` rules check only auth token claims and `resource.data` predicates—never `get()`, `exists()`, or document ID regexes.
7. **Timestamp Integrity**: `createdAt` is immutable on updates (`incoming().createdAt == existing().createdAt`) and `updatedAt == request.time` on writes.

## 3. Dirty Dozen Verification Cases (Adversarial)
1. **Unauthenticated draft read**: Anonymous `get` on `products/draft-sku` -> DENIED (`status != 'published'`).
2. **Unauthenticated `list` without filter**: Anonymous `list` on `products` without `where('status', '==', 'published')` -> DENIED.
3. **Non-owner CMS write**: Signed-in non-owner Google user attempting `setDoc` on `products/p1` or `websiteSettings/main` -> DENIED.
4. **Privilege escalation on `adminUsers`**: Non-owner creating `adminUsers/{uid}` with `role: 'owner'` -> DENIED.
5. **Public PII scrape**: Anonymous `list` on `contact_messages` or `newsletter_subscribers` -> DENIED.
6. **Log tampering**: Even Owner attempting `update` or `delete` on `activityLogs/{logId}` -> DENIED (`allow update, delete: if false`).
7. **Negative / oversized prices**: Owner creating product with `priceLkr: -100` -> DENIED.
8. **Invalid enum state**: Product write with `status: 'invalid'` -> DENIED.
9. **Immutable timestamp spoof**: Product update changing `createdAt` -> DENIED.
10. **Arbitrary field injection**: Contact message write injecting `role: 'owner'` -> DENIED (`hasOnly`).

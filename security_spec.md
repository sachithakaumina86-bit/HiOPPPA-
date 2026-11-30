# HI OPPA Firestore Security Specification

## 1. Data Invariants
1. A customer profile at `/customers/{customerId}` can only be read, created, or updated by the verified user whose `request.auth.uid == customerId`.
2. Subcollections under `/customers/{customerId}` (`addresses`, `cart`, `wishlist`) enforce both path ownership (`request.auth.uid == customerId`), parent document existence via `exists(...)` where applicable, and `customerId == request.auth.uid` inside the payload.
3. Orders at `/orders/{orderId}` can only be read or listed when `resource.data.customerId == request.auth.uid` and `request.auth.token.email_verified == true`.
4. New orders created by clients must set `customerId == request.auth.uid`, `orderStatus == 'pending'`, valid positive numeric totals, `createdAt == request.time`, and `updatedAt == request.time`.
5. Public catalog collections (`/products`, `/categories`, `/brands`) are read-only for clients; no client write is permitted.
6. PII-bearing public submission collections (`/newsletter_subscribers`, `/contact_messages`) allow validated `create` only and deny all `read`, `list`, `update`, and `delete` to protect submitter privacy.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Customer Read**: Anonymous `get` on `/customers/uid123` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Profile Read**: User A reading `/customers/userB` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Auth user with `email_verified: false` creating `/customers/uidA` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile**: User A creating `/customers/uidA` with extra key `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` rejects).
5. **Cross-Tenant Order Listing**: User A running unfiltered `list` on `/orders` without `where('customerId', '==', uidA)` -> `PERMISSION_DENIED`.
6. **Order Identity Spoofing**: User A creating `/orders/ord1` with `customerId: 'userB'` -> `PERMISSION_DENIED`.
7. **Order Status Shortcutting**: User A creating `/orders/ord2` with `orderStatus: 'delivered'` -> `PERMISSION_DENIED`.
8. **Order Total Tampering / Negative Price**: User A creating `/orders/ord3` with `total: -500` -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: Creating `/orders/ord4` with client `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Creating `/orders/` with 200-char invalid ID containing slashes/spaces -> `PERMISSION_DENIED` (`isValidId` rejects).
11. **Catalog Tampering**: Signed-in customer attempting `update` on `/products/medicube-zero-pore-cream` -> `PERMISSION_DENIED`.
12. **PII Scraping on Newsletter/Contact**: Signed-in customer attempting `list` on `/contact_messages` or `/newsletter_subscribers` -> `PERMISSION_DENIED`.

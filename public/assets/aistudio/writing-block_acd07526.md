# HI OPPA — COMPLETE PRODUCTION-READY E-COMMERCE WEBSITE DEVELOPMENT

Act as a senior full-stack software architect, senior React developer, backend engineer, database designer, UI/UX implementation specialist, and e-commerce systems developer.

Your task is to BUILD a complete, functional, responsive, production-ready e-commerce website for **HI OPPA**, a Sri Lankan online retail brand specializing in authentic Korean imported products.

This is a real business website project, not a UI prototype, static landing page, or visual-only demo.

You must implement the actual website, its components, navigation, business logic, data handling, customer interactions, and backend-ready architecture.

Do not merely explain how to build it. Build the application.

---

# 1. BUSINESS IDENTITY

Customer-facing brand name: HI OPPA

Registered company name:
HANGUK ECO TRADE LANKA (PVT) LIMITED

Important brand identity rules:

- HI OPPA is the customer-facing brand.
- HANGUK ECO TRADE LANKA (PVT) LIMITED is the registered legal company name.
- Use HI OPPA for the header, logo, shopping experience, and customer-facing brand identity.
- Use the registered company name in About Us, Company Profile, legal information, and footer.
- Footer may include: "Operated by HANGUK ECO TRADE LANKA (PVT) LIMITED".
- I will provide the official HI OPPA logo. Use the supplied logo exactly as provided.
- Never redesign, recolor, distort, crop, or replace the official logo.

Business location and market: Sri Lanka.

Currency: LKR (Sri Lankan Rupees).

Primary business: Korean imported products, Korean lifestyle products, Korean beauty products, Korean food, and Korean FMCG.

This is NOT a general multi-category marketplace.

Do not add unrelated fashion, electronics, furniture, or other generic marketplace categories.

---

# 2. REFERENCE DESIGN IMPLEMENTATION

I will provide Google Stitch-generated UI/UX screenshots and design references.

These screenshots are the primary visual design references.

Your responsibility is to translate those designs into a fully functional website.

IMPORTANT:

- Carefully inspect all uploaded design screenshots before implementation.
- Identify the page structure, spacing, layout, typography, colors, components, navigation, cards, and responsive patterns.
- Reproduce the supplied designs as closely as possible.
- Do not create a completely different design system.
- Do not simplify the supplied designs into generic templates.
- Maintain the original visual hierarchy and premium e-commerce appearance.
- Use the uploaded actual HI OPPA logo and product images.
- Never replace real product images with unrelated AI-generated products.
- Do not modify product packaging, product labels, or brand identity.
- Where a screenshot does not provide a complete responsive layout, intelligently adapt the same visual design for mobile and tablet.

The finished website should feel like a premium international Korean retail shopping platform.

---

# 3. TECHNOLOGY STACK

Use a modern, maintainable full-stack architecture.

Preferred technologies:

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide icons
- Framer Motion or Motion for refined animations

Backend:
- Node.js backend or supported server-side architecture.
- Firebase Authentication for customer authentication.
- Cloud Firestore for products, categories, customers, carts, and orders.
- Firebase Storage for product image storage where configured.

Use the Firebase integration supported by the development environment.

If Firebase configuration or credentials are not available:

- Create a clean backend service abstraction.
- Implement a clearly identified development/demo data mode.
- Use local persistence only as a development fallback.
- Make it possible to connect the real Firebase backend later without rewriting the entire frontend.
- Never pretend that demo data is live database data.

Code requirements:

- TypeScript throughout.
- Reusable components.
- Modular folder structure.
- Separation of frontend, backend services, data models, and business logic.
- Strong type definitions.
- Proper error handling.
- Form validation.
- Loading states.
- Empty states.
- Success and error feedback.
- Clean and maintainable code.

Do not put the entire application into one large component.

---

# 4. OFFICIAL BRAND COLOR SYSTEM

Use the following official green monochromatic color palette.

Primary colors:

- Light Green: #A5D6A7
- Soft Green: #81C784
- Primary Green: #4CAF50
- Deep Green: #388E3C
- Dark Green: #1B5E20
- White: #FFFFFF

Supporting colors:

- Near Black: #171C18
- Light Grey: #F5F7F5
- Border Grey: #E6EBE6

Color rules:

- Main website background: White.
- Primary CTA buttons: #4CAF50.
- Button hover: #388E3C.
- Main headings: #1B5E20.
- Light promotional backgrounds: #A5D6A7 and #81C784.
- Footer background: Dark Green or a suitable deep green.
- Borders and dividers: #E6EBE6.
- Body text: #171C18.

IMPORTANT:
Do not introduce pink, purple, orange, or unrelated accent palettes.

Keep the entire website visually consistent with this green identity.

---

# 5. PRODUCT CATALOG STRUCTURE

Build a flexible product catalog system.

Main categories:

1. K-Beauty
   - Korean skincare
   - Face creams
   - Eye creams
   - Serums
   - Cleansers
   - Toners
   - Sunscreens
   - Cosmetics

2. K-Food
   - Korean instant noodles
   - Korean ramen
   - Korean snacks
   - Korean beverages
   - Korean food products

3. K-Lifestyle
   - Korean lifestyle products
   - Everyday lifestyle essentials
   - Relevant Korean consumer products

4. K-Goods
   - Korean FMCG
   - Personal care
   - Everyday consumer goods
   - Other genuine Korean imported products

Example products supplied for the initial catalog:

K-Beauty:
- Medicube PDRN Pink Peptide Eye Cream
- Medicube Zero Pore One Day Cream

K-Food:
- Nongshim Shin Ramyun
- Nongshim Neoguri
- Nongshim Ansung Ramen
- Nongshim Hot Dak Stir-Fry Ramen

Example brands:
- Medicube
- Nongshim
- Anua
- COSRX
- Beauty of Joseon
- SKIN1004
- Torriden
- Round Lab

These are examples for catalog structure. Do not assume every brand or product is currently in stock.

IMPORTANT PRODUCT DATA RULES:

- Do not invent real prices.
- Do not invent stock quantities.
- Do not invent ingredients, product benefits, customer reviews, or ratings.
- Use supplied product data and uploaded images where available.
- Any temporary sample product data must be clearly marked as demo content.
- Create flexible data models so products and categories can be updated later.

Each product should support:

- Product ID
- Product name
- Slug
- Brand
- Main category
- Subcategory
- Product description
- Product images
- Price in LKR
- Original price
- Discount information
- Stock quantity
- Availability status
- Product variants
- SKU
- Product specifications
- Ingredients, where relevant and supplied
- Featured status
- Best seller status
- New arrival status
- Special offer status
- Related products
- Creation date
- Updated date

---

# 6. WEBSITE PAGES AND ROUTING

Build all customer-facing pages.

Required routes:

- /
- /shop
- /category/:slug
- /brand/:slug
- /product/:slug
- /search
- /cart
- /checkout
- /login
- /register
- /forgot-password
- /account
- /account/profile
- /account/orders
- /account/orders/:id
- /account/wishlist
- /about
- /contact

All routes must work correctly.

Use reusable layouts and shared components.

The header, footer, navigation, product cards, and other shared elements must remain consistent throughout the website.

---

# 7. HOMEPAGE — TOP PRIORITY

The homepage must be visually impressive, premium, image-rich, and feel like a complete international e-commerce store.

Implement the homepage with these sections:

1. Announcement / promotional bar.
2. Premium sticky navigation header.
3. Large hero campaign banner.
4. Shop by Collection.
5. Featured K-Beauty products.
6. Featured K-Food products.
7. Best-selling Korean products.
8. Shop by Korean Brand.
9. K-Lifestyle collection.
10. Korean FMCG and Everyday Favourites.
11. New Arrivals.
12. Special Offers.
13. Premium promotional campaign banners.
14. Newsletter subscription.
15. Complete footer.

Homepage design requirements:

- Large, high-quality campaign imagery.
- Actual Korean product photography.
- Multiple product grids.
- Horizontal product carousels.
- Editorial-style promotional banners.
- Different visual layouts for different sections.
- Balanced whitespace.
- Premium typography.
- Smooth scrolling.
- Clear CTA buttons.
- Strong shopping-focused visual hierarchy.

Do not make the homepage look like a sparse corporate landing page.

The homepage should communicate immediately that HI OPPA is a Korean products shopping destination.

Hero headline example:

"DISCOVER THE BEST OF KOREA"

Supporting text:

"Your favourite Korean beauty, food and lifestyle essentials — all in one place."

CTA buttons:

- SHOP KOREAN PRODUCTS
- EXPLORE COLLECTIONS

Use a suitable multi-slide hero campaign if the supplied design supports it.

---

# 8. PRODUCT CARD SYSTEM

Product cards are a critical part of this website.

Create premium rectangular product cards similar to professional international e-commerce websites.

Card requirements:

- White rectangular card.
- Large square product image area.
- Product image should occupy approximately 65–75% of the card's visual area.
- Use object-fit: contain for product packaging.
- Never crop important packaging or product labels.
- Brand name.
- Product name.
- Current price in LKR.
- Original price where applicable.
- Genuine discount badge where applicable.
- Wishlist heart icon.
- Quick View action.
- Add to Cart button.
- Stock availability indicator.

Interaction:

- Subtle image zoom on hover.
- Smooth card hover elevation.
- Wishlist feedback.
- Add-to-cart feedback.
- Quick View modal or drawer.
- Clear button loading and success states.

Responsive product grid:

- Desktop: 4–5 columns depending on available width.
- Tablet: 3 columns.
- Mobile: 2 columns.

Maintain consistent card heights, image areas, typography, and spacing.

Do not use floating product images without proper card structure.

---

# 9. SHOP ALL / PRODUCT LISTING

Build a fully functional product listing page.

Features:

- Product grid.
- Search.
- Category filtering.
- Subcategory filtering.
- Brand filtering.
- Minimum and maximum price filtering.
- New Arrivals filter.
- Best Sellers filter.
- Special Offers filter.
- In-stock filter.
- Sorting.

Sorting options:

- Featured
- Newest
- Price: Low to High
- Price: High to Low
- Popularity

IMPORTANT FILTER LOGIC:

Filters must work together.

Example:

When a customer selects K-Beauty and then selects Medicube, show only Medicube products belonging to K-Beauty.

Changing a filter must update the product list immediately.

Additional features:

- Active filter chips.
- Clear all filters.
- Product count.
- Pagination or Load More.
- Mobile filter drawer.
- Desktop filter sidebar.

Use URL query parameters for important filter and search states where appropriate.

---

# 10. SEARCH SYSTEM

Implement a functional search system.

Search across:

- Product names.
- Brand names.
- Categories.
- Subcategories.
- Product keywords.

Requirements:

- Search suggestions.
- Matching product thumbnails.
- Search results page.
- No-result state.
- Clear search action.
- Keyboard-friendly interaction.

Search should be usable from the main header on desktop and mobile.

---

# 11. PRODUCT DETAILS PAGE

Build a complete product details page.

Include:

- Product image gallery.
- Main product image.
- Thumbnail images.
- Product brand.
- Product title.
- Current price.
- Original price where relevant.
- Genuine discount information.
- Availability.
- Product description.
- Product specifications.
- Ingredients where relevant and supplied.
- Variant selection where applicable.
- Quantity selector.
- Add to Cart.
- Buy Now.
- Wishlist.
- Related products.
- Recently viewed products.

The image gallery must be responsive.

Product variants must be selectable before adding the item to the cart.

Do not display fabricated reviews or product claims.

---

# 12. SHOPPING CART

Build a functional shopping cart.

Features:

- Add product to cart.
- Remove product.
- Update quantity.
- Select product variants.
- Display product images.
- Display unit prices.
- Calculate line totals.
- Calculate subtotal.
- Display shipping charges when configured.
- Display discounts when applicable.
- Calculate final total.

The cart should:

- Persist between page refreshes.
- Be associated with the authenticated customer when logged in.
- Support guest shopping.
- Display a cart item count in the header.
- Show a useful empty cart screen.
- Provide a clear Continue Shopping action.
- Provide a Proceed to Checkout action.

All calculations must be accurate and validated.

Never trust client-side prices or totals when creating a real order. Recalculate order values using trusted backend product and pricing data.

---

# 13. CHECKOUT SYSTEM

Build a clean, trustworthy checkout experience for Sri Lankan customers.

Customer information fields:

- Full Name
- Mobile Number
- Email Address
- Address
- District
- City
- Postal Code
- Additional Delivery Notes

Checkout should include:

- Customer details.
- Delivery address.
- Order summary.
- Product quantities.
- Subtotal.
- Shipping fee.
- Discount.
- Final total.
- Payment method selection.
- Order confirmation.

Payment method UI:

1. Cash on Delivery (COD).
2. Bank Transfer.
3. Online Payment Gateway — only when a real gateway integration is configured.

IMPORTANT:

Do not create fake payment gateway functionality.

If no gateway credentials are supplied, clearly identify online payments as unavailable or not yet configured.

For bank transfer, provide configurable bank details and an appropriate payment instructions area. Do not invent bank account information.

For COD, create a proper order record with payment status marked as pending or cash-on-delivery as appropriate.

Backend must validate:

- Product availability.
- Stock quantities.
- Current product prices.
- Shipping fees.
- Discount eligibility.
- Customer information.

Create a unique order reference.

Prevent duplicate order creation caused by repeated clicks.

After successful order placement, show an order confirmation page with:

- Order number.
- Order summary.
- Delivery information.
- Payment method.
- Order status.
- Continue Shopping button.

---

# 14. CUSTOMER AUTHENTICATION

Implement customer authentication.

Required functionality:

- Register.
- Login.
- Logout.
- Forgot password.
- Password reset.
- Customer profile.
- Update personal information.
- Manage delivery addresses.
- View order history.
- View individual order details.
- Manage wishlist.

Use Firebase Authentication when configured.

Protect customer-only routes.

Never expose passwords, private credentials, or sensitive account data.

---

# 15. CUSTOMER ACCOUNT AREA

Create a polished customer dashboard.

Sections:

- Account Overview.
- My Profile.
- My Orders.
- Order Details.
- My Wishlist.
- Saved Addresses.
- Logout.

Order history should display:

- Order reference.
- Order date.
- Total amount.
- Payment method.
- Order status.

Use clear status indicators such as:

- Pending
- Confirmed
- Processing
- Shipped
- Delivered
- Cancelled

Do not allow customers to access another customer's orders.

---

# 16. WISHLIST

Implement a functional wishlist.

Features:

- Add product to wishlist.
- Remove product from wishlist.
- Display wishlist products.
- Add wishlist product to cart.
- Persist wishlist for authenticated customers.
- Provide guest wishlist persistence where practical.

Wishlist icons across product cards and product detail pages must remain synchronized.

---

# 17. ABOUT US / COMPANY PROFILE

Create an About Us page.

Use HI OPPA as the customer-facing brand and clearly identify the legal company:

HANGUK ECO TRADE LANKA (PVT) LIMITED

Include:

- Brand introduction.
- Company profile.
- Korean imported product focus.
- K-Beauty, K-Food, K-Lifestyle and Korean FMCG.
- Brand values.
- Customer-focused shopping experience.

At the bottom of this page, include clearly separated, expandable or well-structured sections for:

1. Privacy Policy.
2. Terms & Conditions.
3. Shipping & Delivery Policy.
4. Return & Refund Policy.

IMPORTANT:

These policy sections must be part of the About / Company Profile page.

Do not add them as separate main navigation tabs.

Use clearly marked editable placeholder content until the company supplies its actual legal policies.

Do not invent legal commitments, delivery promises, refund guarantees, or return periods.

---

# 18. CONTACT US

Create a Contact Us page.

Include:

- Contact information section.
- Contact form.
- Name.
- Email.
- Phone number.
- Subject.
- Message.
- Submit button.
- Form validation.
- Success and error feedback.

Provide configurable placeholders for:

- Official phone number.
- WhatsApp number.
- Email address.
- Business address.
- Social media links.

Do not invent actual contact details.

The contact form should use a real backend submission mechanism when configured. Otherwise clearly indicate development/demo mode rather than pretending the message has been sent.

---

# 19. NEWSLETTER

Create a newsletter subscription section.

Features:

- Email input.
- Validation.
- Subscribe button.
- Success feedback.
- Duplicate subscription handling.

Use a backend subscription service when configured.

Do not display fake subscriber counts.

---

# 20. HEADER AND NAVIGATION

Create a premium responsive header.

Desktop navigation:

- Home
- Shop All
- K-Beauty
- K-Food
- K-Lifestyle
- Korean Brands
- New Arrivals
- Special Offers
- About Us

Include:

- HI OPPA logo.
- Search bar.
- Account icon.
- Wishlist icon.
- Cart icon.
- Cart item count.

Implement:

- Sticky header.
- Responsive mobile navigation.
- Mobile menu drawer.
- Mega menu where appropriate.
- Functional navigation links.
- Accessible keyboard navigation.

---

# 21. FOOTER

Build a premium footer using the official dark green palette.

Include:

- HI OPPA branding.
- Short brand description.
- Shop categories.
- Customer service links.
- About Us.
- Contact Us.
- Company information.
- Social media icons.
- Newsletter access if appropriate.

Company legal identification:

HANGUK ECO TRADE LANKA (PVT) LIMITED

Footer statement:

"Operated by HANGUK ECO TRADE LANKA (PVT) LIMITED"

Copyright:

"© 2026 HI OPPA. All rights reserved."

Do not invent social media URLs or contact details.

---

# 22. DATABASE DESIGN

Create a clean and scalable database structure.

Recommended collections or equivalent tables:

- products
- categories
- subcategories
- brands
- customers
- addresses
- carts
- orders
- wishlists
- newsletter_subscribers
- contact_messages
- site_settings

Suggested order fields:

- orderId
- customerId
- customerDetails
- deliveryAddress
- items
- subtotal
- shippingFee
- discount
- total
- paymentMethod
- paymentStatus
- orderStatus
- createdAt
- updatedAt

Use proper relationships and data validation.

Important:

- Customers must only access their own private information.
- Customers must only access their own orders and addresses.
- Product data must not be editable by ordinary customers.
- Use secure Firestore rules or equivalent backend authorization.
- Do not put secret keys in frontend code.
- Validate all sensitive operations on the server.
- Use server-side timestamps.
- Prevent unauthorized access to private records.

Design the data architecture so a separate administrative management system can be added in the future.

However, DO NOT build or generate any admin panel now.

Do not create Super Admin dashboards, admin login pages, inventory management screens, or admin navigation as part of this project.

---

# 23. RESPONSIVE DESIGN

The entire website must work properly on:

- Desktop.
- Laptop.
- Tablet.
- Mobile phones.

Mobile requirements:

- Responsive header.
- Mobile menu.
- Two-column product grids.
- Mobile filter drawer.
- Touch-friendly controls.
- Responsive product gallery.
- Easy quantity selection.
- Easy cart access.
- Optimized checkout forms.
- No horizontal overflow.
- Proper typography scaling.

Do not simply shrink the desktop layout.

Create carefully adapted mobile layouts.

---

# 24. ANIMATIONS AND INTERACTIONS

Use premium, subtle animations.

Examples:

- Smooth scrolling.
- Sticky header transitions.
- Hero carousel transitions.
- Product image zoom.
- Product card hover effects.
- Add-to-cart feedback.
- Wishlist feedback.
- Modal transitions.
- Filter drawer animations.
- Section reveal animations.
- Button hover transitions.

Animations should feel modern, elegant, and polished.

Avoid excessive motion.

Respect prefers-reduced-motion accessibility settings.

Keep performance high, especially on mobile.

---

# 25. SEO AND PERFORMANCE

Implement:

- SEO-friendly page titles.
- Meta descriptions.
- Open Graph metadata.
- Semantic HTML.
- Descriptive image alt text.
- Product structured data where accurate.
- Clean URLs.
- Sitemap support.
- Robots.txt.
- Image optimization.
- Lazy loading.
- Code splitting.
- Optimized asset loading.

Never generate fake product structured data or fabricated reviews.

---

# 26. SECURITY AND RELIABILITY

Implement:

- Input validation.
- Server-side validation.
- Authentication checks.
- Authorization checks.
- Firestore security rules.
- Safe error handling.
- Protected routes.
- Secure environment variables.
- No exposed API secrets.
- No sensitive information in client-side logs.
- Order creation validation.
- Stock validation.
- Duplicate order prevention.
- Safe handling of customer data.

Do not rely only on frontend validation for important operations.

---

# 27. REQUIRED DEVELOPMENT WORKFLOW

Follow this implementation sequence.

PHASE 1 — INSPECT AND PLAN

- Inspect all uploaded Stitch screenshots.
- Inspect the supplied HI OPPA logo.
- Inspect all uploaded product images.
- Identify all required pages and shared components.
- Establish the design system.
- Create the project architecture.
- Identify missing business data without inventing it.

PHASE 2 — BUILD THE CORE UI

- Set up the React and TypeScript application.
- Create the global layout.
- Create the header and footer.
- Create reusable product cards.
- Create homepage sections.
- Create shop and category layouts.
- Create product details layouts.
- Create mobile responsive layouts.

PHASE 3 — IMPLEMENT E-COMMERCE FUNCTIONALITY

- Product browsing.
- Search.
- Filters.
- Sorting.
- Product details.
- Wishlist.
- Shopping cart.
- Quantity calculations.
- Checkout.
- Order confirmation.

PHASE 4 — BACKEND AND DATA

- Configure Firebase when credentials are available.
- Implement authentication.
- Implement Firestore data services.
- Implement customer profiles.
- Implement order persistence.
- Implement secure database access.
- Implement image storage where configured.

PHASE 5 — COMPLETE CUSTOMER EXPERIENCE

- Account pages.
- Order history.
- About Us.
- Company Profile.
- Contact Us.
- Policy sections.
- Newsletter.

PHASE 6 — TESTING AND REFINEMENT

Test all pages and functionality.

Fix:

- Broken routes.
- Non-functional buttons.
- Incorrect product filtering.
- Incorrect cart totals.
- Checkout errors.
- Authentication errors.
- Mobile layout issues.
- Console errors.
- TypeScript errors.
- Missing images.
- Responsive overflow.
- Accessibility issues.

Do not declare the website complete while important functions are still broken.

---

# 28. FINAL ACCEPTANCE CRITERIA

The final website must satisfy all of these requirements:

1. All required customer-facing pages are implemented.
2. The website closely follows the uploaded Stitch designs.
3. The HI OPPA logo is preserved exactly.
4. The official green color palette is used consistently.
5. The website focuses exclusively on Korean imported products and relevant categories.
6. Product cards have premium rectangular e-commerce layouts.
7. Search works.
8. Filters work together correctly.
9. Sorting works.
10. Product detail pages work.
11. Wishlist works.
12. Shopping cart works.
13. Cart calculations are accurate.
14. Checkout validates customer information.
15. Orders can be created and persisted when the backend is configured.
16. Customer authentication works when configured.
17. Customer account pages work.
18. Order history is private to the correct customer.
19. About Us and legal policy sections are present.
20. Contact form has real submission handling when configured.
21. The entire website is responsive.
22. The website has proper loading, empty, success, and error states.
23. No fake payment integrations are presented as real.
24. No fabricated product facts or business information are displayed.
25. No admin panel is created.

---

# 29. FINAL INSTRUCTION

Build this as a complete, premium, scalable Korean-products e-commerce platform for HI OPPA.

Prioritize:

1. Accurate implementation of the supplied Stitch UI/UX.
2. Premium visual quality.
3. A professional shopping experience.
4. Functional e-commerce operations.
5. Secure customer and order data.
6. Responsive mobile experience.
7. Maintainable architecture.

Do not stop after generating the homepage.

Do not provide only code examples or instructions.

Implement the actual application, connect the pages, implement the business logic, and test the complete customer shopping journey.

If any required credentials, business information, product data, or payment integration details are missing, create a clearly documented configuration point and continue implementing the remaining functionality.

Never invent credentials, payment details, legal commitments, product facts, or business contact information.

**The goal is a complete working HI OPPA e-commerce website, not just a beautiful design.**
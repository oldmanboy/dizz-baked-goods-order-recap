# Dizz Baked Goods — 2026 Order & Transaction Recap

A warm artisan bakery web portal connected dynamically to **2026 Master Template; Dizz Baked Goods Order & Transaction Recap** — engineered so **no spreadsheet data or passcodes live in GitHub**, and **zero spreadsheet formulas are ever modified**.

- **Live Portal (GitHub Pages)**: <https://oldmanboy.github.io/dizz-baked-goods-order-recap/>
- **Repository**: <https://github.com/oldmanboy/dizz-baked-goods-order-recap>

## Features
- **Overview Analytics**: Real-time KPI cards (Daily Orders sales, units ordered, Direct Invoices count, sheet lookup alerts) plus chronological Monthly Sales Trend and Sales by Channel charts.
- **Daily Orders**: Paginated live table with multi-filter search (search query, channel, customer type, and critical/warning sheet alert badges).
- **Direct Invoices**: Grouped invoice table with search, status filtering, due dates, and grand totals.
- **Catalog & Pricing**: Searchable `Master Data` pricing directory across channels, SKUs, direct pricing, and reseller pricing.
- **Multi-Line Order Builder + WhatsApp Summary**: Record multi-item orders directly into `Daily Orders` with automatic channel/customer-type price suggestions, live order total calculation, formula-safe Apps Script writes, and one-click WhatsApp order summary copy.
- **Server-Verified Owner Vault**: Protected by `OWNER_PASSCODE` in Google Apps Script; includes `Revenue Recap` (70% Owner / 15% + 15% Investor split) and interactive **3-Year Business Projections** charts and monthly breakdown tables.
- **WCAG 2.1 AA Accessibility**: Handcrafted zero-build Vanilla CSS (`css/styles.css`), skip-to-content link, `:focus-visible` rings, WAI-ARIA `tablist`/`tabpanel` keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), modal focus trap + `Escape` close, screen-reader chart summaries, password visibility toggles, and `prefers-reduced-motion` support.

## Security & Formula-Protection Architecture
- **Google Sheet stays `Restricted`**: Never share the sheet as "Anyone with the link" or use direct `gviz` fetches.
- **Zero Secrets in Git**: `STAFF_PASSCODE` and `OWNER_PASSCODE` live only in Google Apps Script **Script Properties**; the client stores passcodes in memory only for the active session.
- **Strict Role Separation**: Staff/resellers receive only `Daily Orders`, `Direct Order`, and `Master Data`. `Revenue Recap` and `Business Projection` are returned only when `OWNER_PASSCODE` is verified on the server (`?scope=vault`).
- **Formula Protection**: `doPost()` in `apps-script/Code.gs` inspects `existingFormulas` on every cell before writing, so sheet formulas (such as SKU lookups) remain untouched.
- **Clean Data Rules**: Ignores the `Reseller ` tab completely, skips trailing blank template rows, and ignores not-ready rows where `Customer Type` is blank or `'-'` (enforced both on the server and defensively on the client).

## Setup & Re-Deployment
1. **Restrict your Google Sheet**: Open the sheet -> **Share** -> set General Access to **Restricted**.
2. **Deploy `apps-script/Code.gs`**:
   - Open **Extensions -> Apps Script** inside the Google Sheet.
   - Paste the contents of `apps-script/Code.gs` and save.
   - Under **Project Settings -> Script Properties**, configure `STAFF_PASSCODE` and `OWNER_PASSCODE`.
   - Click **Deploy -> New deployment -> Web app** (`Execute as: Me`, `Who has access: Anyone`).
   - Copy the `/exec` Web App URL.
3. **Configure Frontend**:
   - Set `APPS_SCRIPT_URL` in `js/config.js` to your `/exec` URL (currently configured to the live deployment).
4. **Publish via GitHub Pages**:
   - Push changes to `main`; GitHub Pages serves from `main` `/ (root)` with `.nojekyll`.

# Antigravity Handoff & Project Rules

Drop this folder into **Google Antigravity** to continue iterating on the Dizz Baked Goods web app.

## Hard Constraints (Keep These Always)
1. **Never modify formulas on the Google Sheet**: `apps-script/Code.gs` must always check `existingFormulas[c]` before writing any cell in `Daily Orders`.
2. **Keep the Google Sheet `Restricted`**: Never revert to direct client-side `gviz` fetches or commit JSON/CSV snapshots of customer/order data to Git.
3. **Ignore `Reseller ` tab completely** and **ignore `Daily Orders` rows with `Customer Type` = blank or `'-'`** (with or without surrounding quotes).
4. **Keep `Revenue Recap` & `Business Projection` behind server-side `OWNER_PASSCODE`** validation inside `Code.gs`.
5. **Preserve the Warm Artisan Bakery aesthetic**: Cream `#FAF6F0`, Oat `#F3ECE1`, Espresso `#2C1E16`, Caramel `#C47533`, Brioche `#E2A44D`, Playfair Display + Inter, and `assets/emblem.jpg`.

## Suggested Next Iterations in Antigravity
- Add multi-line order cart builder & WhatsApp invoice copy button in `js/app.js`.
- Add full 3-Year Projection charts & monthly tables inside `#vaultContent`.
- Migrate to Vite + Tailwind CLI (replacing the Tailwind CDN script) for instant production builds and GitHub Actions auto-deploy to GitHub Pages.
- Optional: Replace shared passcodes with Google Sign-In / Cloudflare Access for per-user audit trails.

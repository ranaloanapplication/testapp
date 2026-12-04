# UPI Checkout UI Demo

A static, mobile-first checkout demonstration. It uses SQL.js and a local WebAssembly build of SQLite in the browser. There is no Express server, Node runtime requirement for visitors, payment gateway, or external API.

The decorative QR cannot make a payment. The bundled database uses `juniper.demo@invalid`, a non-payable placeholder. Do not configure a real UPI ID unless you have confirmed merchant ownership and authorized payment integration.

## GitHub Pages

The included `.github/workflows/pages.yml` deploys this project folder only, so the reference screenshots and `Code.docx` in the workspace-level `assets` folder are not included. Push this folder as the repository root, then enable GitHub Pages with **GitHub Actions** as the build and deployment source.

The browser loads `database/payment.sqlite` and the vendored SQL.js/WASM files from the same site origin. No CDN or server API is used at runtime. Relative URLs support GitHub Pages project-site paths.

## Local preview

Serve this folder with VS Code Live Server or another static HTTP server and open `index.html`. The SQL.js WebAssembly runtime, SQLite database, scripts, styles, and icons are bundled locally.

The `npm` scripts are only for developers maintaining the static SQLite file:

```sh
npm install
npm run build:database
npm test
```

`npm run build:database` creates or migrates `database/payment.sqlite` with the `payment_settings` table. It preserves existing merchant rows, adds the amount and currency defaults when migrating the earlier schema, and inserts the non-payable demo row only if there are no existing rows.

## Browser-side settings

Expand **Manage demo settings** at the bottom of the checkout to edit the active merchant, UPI ID, amount, and currency. SQL.js updates the active SQLite row and stores the exported database in IndexedDB for that browser. **Save in this browser** does not change the bundled SQLite file or other visitors’ settings. **Restore bundled defaults** discards that browser’s saved copy and reloads the committed database.

Since GitHub Pages is static, visitors can download and inspect the bundled SQLite file and browser-side settings are not private or shared. The application stores no UTR or payment result. It never submits a UTR to a server and never verifies or processes payment.

## Demo behavior

- Paytm and PhonePe open the QR sheet and the resettable 60-second countdown. On mobile, they also attempt the documented `paytmmp://` or `phonepe://` deep link after 500 ms; desktop browsers show the sheet only.
- Deep-link parameters are encoded and use settings from the active SQLite row.
- Both UTR inputs synchronize and accept only 12 numeric digits. Submitting displays: “Demo reference submitted. No payment has been processed or verified.”
- Copy uses the Clipboard API to copy the active demo UPI ID.
- Google Pay is informational only; it does not launch a payment app.
- How-to-find-UTR help and countdown behavior remain local to the page.

## Demo behavior

- Paytm and PhonePe open the QR demonstration sheet and a resettable 60-second countdown. On mobile browsers, they also attempt the documented `paytmmp://` or `phonepe://` app URI after 500 ms; desktop browsers show the sheet only. The UPI ID and merchant name are loaded from SQLite by the API.
- App URIs use only the reference document’s `pa`, `mc` / `tid`, `tn`, and `cu` query keys. Values come from the mock configuration and are query-encoded. The reference document does not include an app-install or app-store fallback.
- Both UTR fields synchronize and accept only 12 numeric digits.
- Copy writes only the configured placeholder UPI ID to the browser clipboard.
- Submitting displays: “Demo reference submitted. No payment has been processed or verified.”
- Google Pay shows an informational toast; no Google Pay app is launched.
- The app URI is only a demo attempt with a fake UPI ID and does not report or verify payment status.

UI-only demo values, amount, labels, instructions, and colors are in `js/config.js`. The merchant name and UPI ID are managed in SQLite.

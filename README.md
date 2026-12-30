# Invoice Approval and Payment Tracker

Invoice Approval and Payment Tracker is an enterprise showcase application for accounts payable teams, built with Syncfusion UI components.

It follows vendor invoices from matching to approval and payment in one workspace: each invoice is compared with its purchase order and receipts, differences are settled with a recorded reason, and every step is kept in an audit trail. It is aimed at finance operations teams and accounts payable managers.

> This is a showcase application with sample data that runs entirely in the browser. It is not intended to be used as a production system without adding a backend, authentication, authorization, auditing, secrets management, and operational controls.

## What the showcase includes

- **Overview:** KPI cards for open payables, exceptions, on-time payment, and cycle time, with charts of invoiced and paid amounts and open exceptions by type
- **Invoices:** the vendor's invoice PDF beside its purchase order and receipt match, with actions to settle price, quantity, and duplicate exceptions
- **Approval Queue:** a Kanban board that moves invoices through approval and allows only valid moves for the current role
- **Payments:** payment scheduling with early-payment discounts and cash due by week
- **Documents:** invoices and vendor letters by vendor, with a Word-style editor for drafting letters
- **Reports:** aging, exceptions, vendor performance, and audit trail, exported to Excel, CSV, and PDF
- **Responsive design:** light and dark themes, a collapsible icon sidebar, and the ability to reset to the demo data

### Try it

Open invoice INV-1287 on **Invoices**. Choose **Pay matched amount**, give a reason, and create the vendor letter. Set **Acting as** to AP Manager, approve the card on **Approval Queue**, and schedule the payment on **Payments**.

## Syncfusion components used

Data Grid, PDF Viewer, Kanban, Charts, Document Editor, File Manager, Dialog, Sidebar, DropDownList, MultiSelect, DatePicker, DateRangePicker, TextBox, Tooltip, and Toast.

## Platforms

| Platform | Folder | Status |
| --- | --- | --- |
| React | [`react/`](react/) | Available |

### React technology

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript 7, Vite 8, Tailwind CSS 4 |
| Components | Syncfusion Essential Studio for React 35.2.12 (Tailwind 3 light and dark themes) |
| Data | Local JSON sample data; changes are saved in the browser's local storage |
| Hosting | A dependency-free Node.js static server (`server.mjs`), or any static host |

## Repository structure

```text
showcase-invoice-approval-payment-tracker/
└── react/
    ├── src/              # Pages, components, business rules, adapters, and styles
    ├── public/data/      # Sample invoices, orders, receipts, and payments
    ├── tests/            # Unit tests (node --test)
    ├── scripts/          # Sample data generator and build helpers
    ├── server.mjs        # Static host for production builds
    └── .env.example      # Syncfusion license key variable
```

## Run locally (React)

### Prerequisites

- Node.js 24 or later
- A Syncfusion license key for Essential Studio 35.x, React platform (a [free trial or community license](https://www.syncfusion.com/sales/licensing) works)

### Steps

```bash
cd react
npm ci
cp .env.example .env
```

Set `VITE_SYNCFUSION_LICENSE_KEY` in `.env` to your license key, then start the development server:

```bash
npm run dev
```

Open `http://127.0.0.1:5179/invoice-approval-payment-tracker/react/`.

Without a license key, the app still runs, but the Syncfusion components show a license banner. Never commit your `.env` file.

## Build and test

```bash
cd react
npm test
npm run build
```

`npm run build` type-checks the app and writes the production site to `dist/`, including Brotli and gzip copies of the large files. To serve the build locally:

```bash
PORT=8080 npm start
```

Open `http://localhost:8080/invoice-approval-payment-tracker/react/`. A health check is available at `/healthz`.

`npm run fixture` rebuilds the sample data in `public/data/`.

## Deploy

The app is served under the base path `/invoice-approval-payment-tracker/react/`.

- **Node.js host:** deploy `dist/`, `server.mjs`, and `package.json`, and start it with `node server.mjs`. The server reads `PORT`, serves the compressed copies when the browser accepts them, and falls back to `index.html` for app routes.
- **Static host:** serve `dist/` under the base path and rewrite unknown routes under that path to `index.html`.

To use another base path, change `base` in `vite.config.ts`, the icon address in `index.html`, and the path in `server.mjs`.

Syncfusion licensing is client-side, so a production build contains the license key it was built with. Build with the key that is licensed for the site you deploy.

## Notes and limitations

- All companies, people, and amounts are sample data, and no money moves.
- The sample dates stay current: when the app loads, it moves every date forward by whole weeks, so "today" is the most recent Tuesday. Saved changes keep the demo in the week they were made until it is reset.
- Changes are kept in the visitor's own browser, and **Reset to demo data** restores the original set. Set `VITE_APP_PROFILE=public` in `.env` to keep changes only until the browser tab closes.
- To connect your own backend, replace the adapters in `src/adapters/`. The interfaces they implement are in `src/application/`.
- "Acting as" is a demo switch, not a sign-in. Enforce roles on your server.
- The price tolerance, the single approval step, and the target bands are sample values, not an accounting standard.
- The Document Editor has no spell check or PDF export, and the File Manager has no upload, because they need a server.
- The page loads its font from Google Fonts. Syncfusion components can send component usage data (component names, versions, and a random machine ID) from development addresses. It includes none of the app's data.
- Tested in Chromium on macOS. Not yet tested in Safari, Firefox, or with a screen reader.

## Licensing

Syncfusion packages are governed by Syncfusion's licensing terms. Review the [Syncfusion licensing documentation](https://www.syncfusion.com/sales/licensing) before redistributing or deploying the application. Publishing this source repository does not grant a license to Syncfusion products.

## Intended audience

This showcase is useful for engineering leaders, architects, product teams, and developers evaluating how a document, workflow, and analytics application can be built with Syncfusion UI components.

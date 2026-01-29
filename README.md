# GEO B Page (Purchase)

Standalone purchase landing page for the GEO report (B page). Built with Vite + React + TypeScript.

## Requirements Recap
- 9.9 RMB purchase flow with Alipay/WeChat selection
- Expandable purchase form (email required)
- QR/payment step + polling + redirect to A page
- Trust elements + partner logo wall (infinite scroll)

## Local Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Environment Variables

Create a `.env` file as needed:

```
VITE_API_BASE_URL=
VITE_USE_MOCKS=true
```

- `VITE_API_BASE_URL`: API base URL for order/payment endpoints.
- `VITE_USE_MOCKS`: set to `true` to use mock payment flows while Alipay parameters are pending.

## Payment Notes

Alipay parameters are pending approval. Frontend uses mock flow when `VITE_USE_MOCKS=true`.
Backend must implement async notify handling as source of truth (see `支付宝电脑网站支付技术集成手册.md`).

## Assets

- Partner logos: `logos/`
- Layout reference: `as_sample.html`

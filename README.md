# QR Digital Loyalty Card Platform

Zero-subscription QR Digital Loyalty Card system backed by Supabase (RLS + Realtime on `public.pending_claims`).

## Repository Layout

- `customer-web/` — Mobile-first React + Vite + Tailwind CSS SPA for customers (`/` shop info & live stamp lookup, `/claim?t=<token>` QR stamp claim flow, downloadable high-DPI PNG/PDF loyalty card with embedded QR).
- `owner-android/` — React + Vite + Tailwind CSS owner dashboard that runs both as a standalone web client and packaged inside Apache Cordova (`com.loyalty.owner`) as a signed Android release APK.

## Environment Variables

Both apps read Vite environment variables (`import.meta.env`) and never hardcode credentials:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
VITE_PUBLIC_SITE_URL=https://your-customer-site.example
```

See `customer-web/.env.example` and `owner-android/.env.example`.  
Local `.env` files are gitignored. Set these same variables in your Cloudflare or Vercel dashboard for cloud builds.

## Local Development

### Customer Website (`customer-web/`)
```bash
cd customer-web
npm install
npm run dev       # http://localhost:5173
npm run build     # Type-checks and outputs dist/
npm run preview   # Previews dist/ on http://localhost:4173
```

### Owner Dashboard Web Mode (`owner-android/`)
```bash
cd owner-android
npm install
npm run dev       # http://localhost:5174
npm run build     # Type-checks and outputs www/ (no cordova.js needed for web)
npm run preview   # Previews www/ on http://localhost:4174
```

## Deploying `customer-web/`

All SPA routing configs are pre-configured so `/claim?t=<token>` resolves without 404s:

- **Cloudflare Workers** (`wrangler.jsonc` at root or `customer-web/wrangler.jsonc`): uses `"not_found_handling": "single-page-application"` (no `_redirects` file is used because Workers Static Assets rejects `/* /index.html 200` with error `100324`).
- **Cloudflare Pages**: set root directory to `customer-web`, build command `npm run build`, output directory `dist`. Pages serves `index.html` automatically for SPA routes like `/claim` when no `404.html` is present.
- **Vercel** (`customer-web/vercel.json`): set root directory to `customer-web`, build command `npm run build`, output directory `dist`.

Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_PUBLIC_SITE_URL` in the hosting dashboard before deploying.

## Android APK Signing & Backup (Important!)

Keep these gitignored signing files backed up in a secure location outside Git (e.g., encrypted cloud drive or password manager). Losing them means future APK updates cannot overwrite the installed app on the owner's phone:

- `owner-android/release.keystore` (PKCS12, RSA 2048-bit, alias `loyalty-owner`, valid 10,000 days)
- `owner-android/build.json` (template provided in `owner-android/build.json.example`)

Never commit `.env`, `release.keystore`, or `build.json` to Git.

## Building & Sideloading the Signed Android APK

Prerequisites: Node.js 20+, JDK 17, Android SDK (`platform-tools`, `platforms;android-35`, `build-tools;35.x`), and Cordova CLI (`npm install -g cordova`).

```bash
cd owner-android
# First-time setup only (if platforms/android does not exist):
cordova platform add android@14.0.1

# Build signed release APK:
npm run android:release
```

`npm run android:release` builds the Cordova web bundle (`www/` with `cordova.js` injected), runs:
```bash
cordova build android --release -- --packageType=apk --buildConfig=build.json
```
and copies the signed APK to:
```text
owner-android/dist-apk/owner-loyalty-signed.apk
```

For a debug APK during development:
```bash
npm run android:debug
```

### Verify Signature
```bash
apksigner verify --verbose --print-certs owner-android/dist-apk/owner-loyalty-signed.apk
```

### Sideloading onto the Owner's Android Phone
1. **Create a dedicated shop owner account (not your Supabase dashboard login):** in Supabase Dashboard → **Authentication → Users → Add user**, create an email + password solely for the shop (and disable public signups under **Authentication → Sign In / Providers** so strangers cannot register as owners).
2. Transfer `owner-android/dist-apk/owner-loyalty-signed.apk` to the Android phone via USB cable, Quick Share, Google Drive, or messaging app.
3. Tap the `.apk` file and allow **Install unknown apps** for the file manager/browser if prompted.
4. Open **Chabz Loyalty**, allow **Notifications** and **SMS** permissions when prompted (plus Storage on Android 9 and older), sign in **once** with your dedicated shop owner account (keep **Keep me signed in on this device** checked—or uncheck it if you prefer signing in every time), and tap **Test Chime** to verify sound & notification banner.
5. **Recommended counter-phone setting:** open Android **Settings → Apps → Chabz Loyalty → Battery → Unrestricted** so Android keeps scan alerts running smoothly when the screen turns off. (QR poster PNGs save to **Gallery → `Pictures/ChabzLoyalty`** and PDFs save to **Files → `Download/ChabzLoyalty`**.)

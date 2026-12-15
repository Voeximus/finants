# FinAnts — Private Household Finance App

A clean, phone-first household finance PWA built from scratch for **Gino & Xinyan**.

## Highlights
- **4 clean screens only:** Home, Spending & Budgets, Goals & Debt Simulator, and Multi-Bank Hub.
- **Mine / Hers / Ours switcher everywhere:** Flip every chart, balance, budget, and ledger view across `All`, `Ours (Joint)`, `Gino`, and `Xinyan`.
- **Direct Live Vault Bridge:** Connects straight to your existing Supabase vault (`ganzefaciiyibselizqi.supabase.co`) and live Plaid Edge Function — loading all 1,000+ historical transactions via paged reads with zero re-entry and zero schema bloat.
- **Accurate household accounting:** Automatically excludes transfers, credit-card payments, and pending holds from monthly spending; honors transaction splits, raw bank descriptors, conservative biweekly income (`× 2`), yearly bill anchors, and paid-off debt auto-hiding.
- **Phone-ready PWA & Bilingual (`EN` / `中文`):** Pin straight to iPhone or Android home screens.

## Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Connect Your Live Vault
Either:
1. Copy `.env.example` to `.env.local` and paste your `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, **or**
2. Click **"Sign In to Live Vault"** inside the app and paste your Publishable Key once, then sign in with your existing household email and password.

## Deploying for Both Phones (Vercel)
1. Push this repo to GitHub and import it in [Vercel](https://vercel.com) (free tier).
2. Add two Environment Variables in Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://ganzefaciiyibselizqi.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
3. For **Plaid OAuth banks** (Chase, Bank of America, Capital One, etc.): add your Vercel URL (e.g. `https://finants.vercel.app`) in Plaid Dashboard → Team Settings → API → Allowed redirect URIs and update `PLAID_REDIRECT_URI` in your Supabase Edge Function secrets.
4. On both phones, open the URL and tap **Share → Add to Home Screen**.

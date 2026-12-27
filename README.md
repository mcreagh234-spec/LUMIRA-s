# LUMIRA — eigener Shop (deutsch), Netlify + Whop

- `index.html` Landingpage · `assets/lumira.css` / `assets/lumira.js`
- `checkout.html` + `assets/checkout.js` eigene Kasse mit Whop-Kartenfeld; Server: `netlify/functions/whop-pay.mjs`
- Preise, Sets und Whop-Plan-IDs: `data/catalog.json` → `products[0].bundles.tiers[].whop_plan` (Zuordnung über den Preis in EUR)
- Rechtstexte: `impressum.html`, `datenschutz.html`, `agb.html`, `widerruf.html`, `versand.html` — gelb markierte Felder ausfüllen
- Netlify-Umgebungsvariable: `WHOP_API_KEY`

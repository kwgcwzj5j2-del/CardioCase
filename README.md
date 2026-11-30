# CardioCase

Esetalapú kardiológiai döntéshozatal-gyakorló: 100 eset (STEMI-telefon, SBO-konzílium, osztály, ambulancia), szintetikus 12 elvezetéses EKG és monitor, ESC-indoklás és hazai gyakorlat, ismétlési sor, gyengeségtérkép, csoportkódos regisztráció, visszajelzés az esetekre.

## Felépítés

```
web/                 statikus app (build nélkül), ezt szolgálja ki a Cloudflare
  index.html, style.css, app.js, store.js, ecg.js, config.js
  cases.json         a 100 eset (demo módhoz és forrásként)
supabase/
  schema.sql         táblák, jogosultságok (RLS), csoportkód-függvény
  seed_1..4.sql      a 100 eset betöltése
tools/               export a prototípusból, seed-generátor, füstteszt
wrangler.toml        Cloudflare Workers (statikus eszközök)
```

Ha a `web/config.js` üres, az app **demo módban** fut: az esetek a `cases.json`-ból jönnek, a haladás csak az adott böngészőben mentődik. Így telepítés előtt is kipróbálható.

## Telepítés lépésről lépésre

### 1. Supabase-projekt
1. supabase.com → **New project** (pl. `cardiocase`, régió: Frankfurt). A jelszót mentsd el.
2. **SQL Editor → New query**: másold be a `supabase/schema.sql` tartalmát → **Run**.
3. Ugyanígy egymás után futtasd a `seed_1.sql`, `seed_2.sql`, `seed_3.sql`, `seed_4.sql` fájlokat.
4. A csoportkód a sémában `CARDIO-2026` – írd át, mielőtt kiadod:
   ```sql
   update public.groups set join_code = 'SAJAT-KOD' where join_code = 'CARDIO-2026';
   ```
5. **Authentication → URL Configuration**: a *Site URL* legyen a későbbi app-cím (pl. `https://cardiocase.<fiók>.workers.dev`).
6. **Project Settings → API**: másold ki a *Project URL*-t és az *anon public* kulcsot.

### 2. Beállítás
`web/config.js`:
```js
export const SUPABASE_URL = 'https://xxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJ...';
```
(Az anon kulcs nyilvános lehet; a hozzáférést az RLS szabályozza.)

### 3. GitHub
Új privát repo (pl. `CardioCase`), töltsd fel a mappa tartalmát (GitHub weben: **Add file → Upload files**).

### 4. Cloudflare Workers
1. Cloudflare Dashboard → **Workers & Pages → Create → Import a repository** → válaszd a repót.
2. A build parancs maradhat üresen; a deploy parancs: `npx wrangler deploy` (a `wrangler.toml` megadja, hogy a `web/` mappát szolgálja ki).
3. A kapott `*.workers.dev` címet írd be a Supabase *Site URL*-be (1/5. lépés).

### 5. Saját admin-jog
Regisztrálj az appban a csoportkóddal, majd a Supabase SQL Editorban:
```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'SAJAT@EMAIL.HU');
```
Adminként a **Visszajelzés** fülön mindenki megjegyzését látod, és megoldottnak jelölheted.

## Esetek módosítása
Az esetek a `cases` tábla `data` oszlopában vannak (JSON). Kisebb javítás közvetlenül a Supabase Table Editorban is megy; a `published = false` elrejti az esetet. Nagyobb csomagot `tools/seed.js`-sel lehet újragenerálni a `cases.json`-ból:
```
node tools/seed.js web/cases.json supabase
```

## Ismétlési logika
A rontott (vagy csak „elfogadható”) döntések 1 nap múlva visszajönnek; helyes válasz után 3, 7, majd 21 nap, utána kikerülnek a sorból.

## Fontos
Az esetek oktatási célúak. A dózisok és ajánlási osztályok egy része lektorálásra vár – a **Megjegyzés** gombbal jelezd, ami javításra szorul.

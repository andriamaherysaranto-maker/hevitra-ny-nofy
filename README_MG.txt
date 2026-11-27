HEVITRY NY NOFY — BACKEND + BASE DE DONNÉES + ESPACE ADMINISTRATEUR
===============================================================

INONA NO AO ANATY
- Node.js + Express API.
- SQLite database (data/hn.sqlite) ho an'ny mpampiasa sy fandoavana.
- Kaonty misy password hashing (bcrypt).
- Session cookie HttpOnly.
- Espace administrateur: /admin
- Lisitry ny mpikambana, famintinana, fandoavana MVola miandry.
- Rehefa ankatoavin'ny admin ny fandoavana, dia omena Premium 1 volana ilay mpampiasa.
- Fandoavana MVola dia fanamarinana TANANA; tsy misy fifandraisana API amin'ny MVola.

FEPETRA ALOHAN'NY FANOMBOHANA
1. Mametraka Node.js 20 na mihoatra.
2. Sokafy ny dossier.
3. Manaova copie .env.example ho .env.
4. Ovay ny ADMIN_EMAIL sy ADMIN_PASSWORD (teny miafina matanjaka, 12+ tarehintsoratra).
5. Ovay SESSION_SECRET ho sanda lava sy kisendrasendra.
6. Alefaso: npm install
7. Alefaso: npm start
8. Sokafy http://localhost:3000/admin

FAMPIASANA
- Ny API /api/auth/register sy /api/auth/login no mamorona/mampiditra mpampiasa.
- Ny mpampiasa miditra dia mandefa référence MVola amin'ny POST /api/payments.
  JSON: {"reference":"REF12345","senderPhone":"034...","note":"Premium 1 volana"}
- Admin miditra ao /admin, mijery ny vola ao amin'ny kaonty MVola tena izy, dia manindry Hamarino raha voaray tokoa.
- Rehefa approved dia ampiana 1 volana ny premium_expires_at.
- Tsy tokony hankatoavina raha tsy voamarina ao amin'ny MVola fa tena tonga ny vola.

FANAMARIHANA LEHIBE
- Ity dia backend starter azo andramana, fa tsy mbola napetraka amin'ny Internet.
- Tsy mbola nampifandraisina amin'ny formulaire kaonty ao amin'ny index.html taloha ny API. Ny interface app mbola misy kaonty demo eo an-toerana; mila dingana fampidirana API manaraka vao tena mampiasa ity serveur ity.
- Tsy mbola misy fanarenana teny miafina amin'ny mailaka, fanamarinana mailaka, backup mandeha ho azy, na rafitra support.
- Alohan'ny famoahana ho an'ny daholobe dia mila HTTPS, backup, fanamafisana fiarovana, fanandramana, ary hosting.
- Aza mampiasa ADMIN_PASSWORD ohatra. Tehirizo miafina ny .env ary aza alefa amin'ny olona.
- Raha hapetraka amin'ny serveur tena izy dia apetraho NODE_ENV=production ary APP_ORIGIN amin'ny domain HTTPS-nao.
- MVola: ny laharana fandraisana voatondro ao amin'ny configuration dia 0342877265. Tsy manamarina ho azy ny SMS na ny transfert ity rafitra ity.

API FOTOTRA
GET  /api/health
POST /api/auth/register      {name,email,password}
POST /api/auth/login         {email,password}
POST /api/auth/logout
GET  /api/me
POST /api/payments           {reference,senderPhone,note}
GET  /api/payments/mine
GET  /api/admin/summary      (admin)
GET  /api/admin/users        (admin)
GET  /api/admin/payments     (admin)
POST /api/admin/payments/:id/review {decision:"approve"|"reject",note}

DINGANA FAMPIFANDRAISANA APP ↔ SERVEUR
- Nohavaozina ny public/index.html: inscription/login dia miantso /api/auth/register sy /api/auth/login.
- Ny app dia manamarina ny session amin'ny /api/me.
- Ny fangatahana MVola dia alefa amin'ny /api/payments ary ny tantara dia alaina amin'ny /api/payments/mine.
- Mila alefa amin'ilay serveur Express iray ihany ny app sy ny API (same-origin). Raha misaraka ny domaine dia mila amboarina CORS, cookie domain, secure cookie ary CSRF protection.
- Ny kaonty demo localStorage taloha dia tsy afindra ho azy; mila misoratra anarana indray amin'ny serveur.
- Ity dia PWA/web app mifandray amin'ny backend fa tsy APK Android voa-compilé. Mila Android Studio/Capacitor build manaraka raha tena APK no tadiavina.

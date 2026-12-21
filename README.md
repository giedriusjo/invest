# Kaupimo detektorius

Puslapis, kuris parodo, ar stambūs investuotojai (fondai, institucijos) kaupia akciją ar ją parduoda. Pradžioje – NVIDIA (NVDA).

**Kaip veikia:**

- Kiekvieną darbo dieną po JAV biržos uždarymo (00:30 Vilniaus laiku) GitHub pats pasiima naujus duomenis iš Alpha Vantage. Jie išsaugomi `data/` aplanke, o puslapis atnaujinamas.
- Puslapis yra paprastas statinis tinklalapis GitHub Pages. Jis veikia telefone ir kompiuteryje, o telefone jį galima įsidėti į pradžios ekraną kaip programėlę.
- API raktas laikomas GitHub Secrets, todėl puslapyje jo niekas nemato.

---

## Įdiegimas (~10 min.)

### 1. Gaukite nemokamą Alpha Vantage raktą

1. Atsidarykite <https://www.alphavantage.co/support/#api-key>.
2. Užpildykite formą („Student“ / „Investor“, el. paštas) ir spauskite **GET FREE API KEY**.
3. Nusikopijuokite raktą (pvz., `ABCD1234EFGH5678`).

> Nemokamas planas leidžia **25 užklausas per dieną**. Vienai akcijai per dieną reikia 3 užklausų. Jei tą patį raktą naudojate ir kitur (pvz., per Claude), limitas bendras.

### 2. Sukurkite repozitoriją

1. GitHub'e spauskite **+** → **New repository**.
2. Pavadinimas, pvz., `kaupimo-detektorius`.
3. Pasirinkite **Public**. Nemokamas GitHub Pages veikia tik su viešomis repozitorijomis; raktas vis tiek liks paslėptas.
4. **Nežymėkite** „Add a README“. Spauskite **Create repository**.

### 3. Įkelkite failus

**Variantas A – per naršyklę (paprasčiausia):**

1. Išarchyvuokite ZIP failą kompiuteryje.
2. Naujoje repozitorijoje spauskite nuorodą **uploading an existing file**.
3. Nutempkite **visą aplanko turinį** (ne patį aplanką) į naršyklės langą ir spauskite **Commit changes**.
4. **Svarbu:** patikrinkite, ar įsikėlė aplankas `.github`. „Mac“ ir „Windows“ taškiniai aplankai dažnai būna paslėpti ir neįkeliami. Jei repozitorijoje nematote `.github/workflows/update-data.yml`:
   - spauskite **Add file** → **Create new file**;
   - į pavadinimo lauką įrašykite `.github/workflows/update-data.yml`;
   - įklijuokite to failo turinį iš ZIP ir spauskite **Commit changes**.

**Variantas B – per terminalą:**

```bash
cd kaupimo-detektorius
git init -b main
git add .
git commit -m "Pirmas įkėlimas"
git remote add origin https://github.com/<JŪSŲ-VARDAS>/kaupimo-detektorius.git
git push -u origin main
```

### 4. Įdėkite API raktą (Secret)

1. Repozitorijoje: **Settings** → kairėje **Secrets and variables** → **Actions**.
2. **New repository secret**.
3. **Name:** `ALPHAVANTAGE_API_KEY` (tiksliai taip).
4. **Secret:** jūsų raktas iš 1 žingsnio. Spauskite **Add secret**.

### 5. Įjunkite GitHub Pages

1. **Settings** → kairėje **Pages**.
2. **Build and deployment** → **Source:** pasirinkite **GitHub Actions**.

### 6. Leiskite Actions rašyti į repozitoriją

1. **Settings** → **Actions** → **General**.
2. Apačioje **Workflow permissions** → pažymėkite **Read and write permissions** → **Save**.

### 7. Paleiskite pirmą kartą

1. Viršuje spauskite **Actions**. Jei GitHub klausia, ar įjungti workflows, spauskite žalią mygtuką.
2. Kairėje pasirinkite **Atnaujinti duomenis ir publikuoti** → dešinėje **Run workflow** → **Run workflow**.
3. Palaukite ~1–2 min., kol abu žingsniai (`update`, `deploy`) taps žali ✅.
4. Jūsų puslapis: **`https://<JŪSŲ-VARDAS>.github.io/kaupimo-detektorius/`**. Tikslią nuorodą rasite **Settings → Pages** viršuje.

Toliau viskas vyksta savaime: darbo dienomis duomenys atsinaujina automatiškai.

---

## Ikonėlė telefone

**iPhone (Safari):**

1. Atsidarykite puslapio nuorodą **Safari** naršyklėje.
2. Apačioje spauskite **Bendrinti** (kvadratas su rodykle aukštyn).
3. **Pridėti prie pradžios ekrano** (*Add to Home Screen*) → **Pridėti**.

**Android (Chrome):**

1. Atsidarykite nuorodą **Chrome** naršyklėje.
2. Viršuje dešinėje **⋮** → **Įdiegti programą** (*Install app*) arba **Pridėti prie pradžios ekrano**.

Ikonėlė atidaro puslapį per visą ekraną, be naršyklės juostų. Jei interneto nėra, rodomi paskutiniai matyti duomenys.

---

## Kitos akcijos

Atidarykite `config.json` (GitHub'e: failas → pieštuko ✏️ ženklas) ir pridėkite simbolius:

```json
{
  "tickers": ["NVDA", "AMD", "MSFT"],
  "delaySeconds": 15
}
```

Išsaugokite (**Commit changes**) ir paleiskite workflow rankiniu būdu (7 žingsnis). Puslapio viršuje atsiras akcijos pasirinkimas.

> Nemokamas limitas – 25 užklausos per dieną. 3 užklausos vienai akcijai reiškia **daugiausia 8 akcijas**.

---

## Jei kas neveikia

| Problema | Ką daryti |
|---|---|
| Actions rodo raudoną ❌ su „Nėra ALPHAVANTAGE_API_KEY“ | 4 žingsnis: patikrinkite, ar secret pavadinimas tiksliai `ALPHAVANTAGE_API_KEY`. |
| ❌ prie `git push` („Permission denied“) | 6 žingsnis: įjunkite **Read and write permissions**. |
| ❌ prie `deploy` | 5 žingsnis: Pages šaltinis turi būti **GitHub Actions**. |
| Puslapyje geltonas pranešimas „nepavyko gauti … duomenų“ | Dažniausiai baigėsi dienos limitas. Rodomi ankstesni duomenys, o kitą dieną viskas atsinaujins. |
| Puslapyje „Rodomi pradiniai duomenys“ | Workflow dar nė karto nebuvo paleistas (7 žingsnis). |
| Telefone rodomi seni duomenys | Uždarykite ir vėl atidarykite programėlę, arba patraukite puslapį žemyn. |
| Workflow nustojo veikti savaime | GitHub išjungia suplanuotus darbus, jei repozitorijoje 60 d. nebuvo jokios veiklos. Actions skiltyje spauskite **Enable workflow**. |

---

## Failai

| Failas | Paskirtis |
|---|---|
| `index.html`, `style.css`, `app.js` | Puslapis |
| `calc.js` | Visi skaičiavimai (kaupimo balas, signalų suvestinė) |
| `scripts/fetch-data.mjs` | Atsisiunčia duomenis iš Alpha Vantage |
| `.github/workflows/update-data.yml` | Kasdienis automatinis paleidimas ir publikavimas |
| `config.json` | Kurias akcijas sekti |
| `data/*.json` | Duomenys (atnaujinami automatiškai – rankomis neredaguokite) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Ikonėlė ir veikimas kaip programėlė telefone |
| `test/` | Automatiniai testai (paleidžiami prieš kiekvieną atnaujinimą) |

Paleisti kompiuteryje (reikia Node.js 20+):

```bash
npm test                                          # testai
ALPHAVANTAGE_API_KEY=jūsų_raktas npm run fetch    # atsisiųsti duomenis
python3 -m http.server 8000                       # atidaryti http://localhost:8000
```

---

## Kaip skaičiuojama

- **Kaupimo balas (0–100):** šešių 20 dienų rodiklių vidurkis: CMF, OBV, A/D linija, apyvartos dalis kylančiomis dienomis, kainos atstumas nuo VWAP ir neįprastos apyvartos dienų kryptis.
- **Signalų suvestinė (1–10):** keturi veiksniai lygiais svoriais, pagal TipRanks „Smart Score“ principą: pinigų srautas, kainos kryptis, institucijos (13F) ir insaideriai (Form 4).
- Svoriai ir ribos sugalvoti, istoriškai nepatikrinti. **Tai ne investicinė rekomendacija.**

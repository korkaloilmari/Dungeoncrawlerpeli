# Kryptblight — Korttien & Taikaesineiden Guideline ("Synergia-Webway")

Tämä dokumentti määrittelee säännöt ja suuntaviivat uusien **korttien** ja **taikaesineiden (reliikkien)** suunnittelulle peliin **Kryptblight** (`js/data.js`, `js/deck.js`, `js/inventory.js`, `js/combat.js`). Tavoitteena on rakentaa kortisto ja reliikkivalikoima yhtenäisenä **synergisenä verkostona (webway)**, jossa eri aseluokat, taikaesineet ja ruudukkotaktiikka ruokkivat toisiaan.

---

## 1. Pelin 3 ydinpiirrettä, joille kortit rakennetaan

1. **Kaksi kättä = Ristisynergiat:** Pelaaja kantaa samanaikaisesti kahta aseluokkaa (**Miekka, Kilpi, Sauva, Jousi** → 6 eri kätisyysparia). Korttien tulee luoda synergioita **luokkien yli**, ei vain yhden aseluokan sisälle.
2. **Pysyvä 5 kortin käsi (max 8):** Kädessä olevia kortteja ei hylätä vuoron lopussa. Pelaaja voi pantata **Alustaja + Lunastaja** -korttipareja oikeaan vuoroon ja rakentaa suuria kombo-vuoroja.
3. **Ruudukko, reliikit & varustekunto:** Etäisyys (`1` vs `2–3`), seinät, liike, moni-iskut (*Hiilensilmä*), kriittiset osumat (*Luunopat*, *Tikari*), haavat (*Verimalja*), heijastus (*Peilikiven Siru*) ja valo (*Soihtu*, *Valon Kosketus*) ovat pelin sisäänrakennettuja synergiakoukkuja.

---

## 2. Viisi yhteistä synergiapilaria (Webway-runko)

Jokaisen uuden kortin tulee kytkeytyä **1–2 yhteiseen pilariin**, joita jakaa vähintään kaksi eri aseluokkaa:

| Pilari | Ydinmekaniikat | Pääluokat & Reliikit | Nykyiset esimerkit |
| :--- | :--- | :--- | :--- |
| **1. Haavat (Debuff)** | `bleeding` (Verenvuoto/Palo), `crippled_legs` (Rampa), `crippled_arms` (Heikentynyt), `stunned` (Tainnutus) | **Miekka + Sauva + Jousi + Kilpi** *(+ Verimalja)* | `Pisto`, `Tulipallo`, `Jääpiikki`, `Polvilaukaus`, `Kilpipuskuri` → `Teloitus`, `Armoton Isku` |
| **2. Bastioni (Torjunta)** | `block` (Torjunta), `thorns` (Vastaisku), panssari, varustekunto | **Kilpi + Sauva + Yleinen** *(+ Peilikiven Siru)* | `Torjuminen`, `Taikakilpi`, `Rautamuuri`, `Kenttäpaikkaus` → `Kilpisyöksy` |
| **3. Sijainti & Tempo** | Etäisyys (`1` vs `2–3`), `pushToDist` (Työntö), `stepBack` (Perääntyminen), `dashToEnemy` (Syöksy), `crippled_legs`, seinät | **Jousi + Sauva + Miekka + Yleinen** | `Työntö`, `Syöksy`, `Vetäytymislaukaus`, `Jääpiikki`, `Polvilaukaus` |
| **4. Virta (Mana & Moni-isku)** | `gainMana`, `draw`, halvat ketjuttajat, `hits` (moni-iskut), kriittiset osumat, vuorolla pelatut kortit | **Sauva + Jousi + Miekka (Tikari) + Yleinen** *(+ Hiilensilmä, Luunopat)* | `Sielun Virta`, `Keskittyminen`, `Taktinen Veto`, `Kaksoisviilto`, `Pikasarja` |
| **5. Veri & Valo (Riski)** | `selfDmg`, matala HP (`lowHpBonus`), `lightTurns` (Valo), parannus, Haamut & myrkky | **Yleinen + Sauva + Miekka + Rotukortit** | `Veriuhri`, `Epätoivoinen Isku`, `Valon Kosketus`, `Sinnikkyys` |

### Ristisynergia-matriisi (6 aseparia)
Kun suunnittelet uutta korttia, tarkista minkä aseparin se herättää eloon:
- **Miekka + Kilpi:** Bastioni ↔ Haavat / Virta (torjunnasta manaa tai vahinkoa, käsien heikennys ruokkii `Armotonta Iskua`).
- **Miekka + Sauva:** Haavat ↔ Virta / Valo (`Tulipallo` sytyttää `Teloituksen`, `Taikakilpi`/`Sielun Virta` ruokkii lähitaistelua).
- **Miekka + Jousi:** Sijainti ↔ Haavat (`Polvilaukaus` rampauttaa → `Syöksy` + `Armoton Isku` / verenvuoto + perääntyminen).
- **Kilpi + Sauva:** Bastioni ↔ Virta (`Taikakilpi` + `Torjuminen` → massiivinen `Kilpisyöksy` ja vastaiskut).
- **Kilpi + Jousi:** Bastioni ↔ Sijainti (etäisyyden pito, työnnöt, tainnutus kun vihollinen pääsee lähelle).
- **Sauva + Jousi:** Sijainti ↔ Virta / Haavat (kiting, `Jääpiikki` + `Polvilaukaus` -lukitus, moni-iskut + loitsubuffit).

---

## 3. Neljä korttiroolia

Jokaisella kortilla tulee olla yksi selvä päärooli:

1. **Alustaja (Enabler):** Luo tilan, jota muut kortit hyödyntävät (haava, torjunta, etäisyys, mana, buffi).
2. **Lunastaja (Payoff):** Palkitsee olemassa olevasta tilasta (esim. *"+X vahinkoa jos kohde vuotaa/on rampa"*, *"vahinko = torjunta"*, *"lisäefekti jos sinulla on torjuntaa"*).
3. **Silta (Bridge) — verkoston liima:** Yhdistää **kaksi eri pilaria** samassa kortissa (esim. *Bastioni + Haava* tai *Sijainti + Virta*). Suurin osa uusista draft-korteista kannattaa tehdä Silloiksi tai Lunastajiksi.
4. **Moottori (Engine / Utility):** Korttinosto, mana-generointi, varustekorjaus, myrkynpoisto, valo tai laumanhallinta (esim. hämähäkkien poikaset).

> **Webway-sääntö ("2 + 1 -sääntö"):** Uusi (ei-perus) kortti ei saa olla pelkkä "tee X vahinkoa". Jokaisen uuden kortin tulee:
> 1. Kytkeytyä **1–2 yhteiseen pilariin**.
> 2. **Synergisoida vähintään 2 oman aseluokkansa kortin kanssa** (sisäinen koheesio, jotta aseluokka toimii runkona).
> 3. **Synergisoida vähintään 1 toisen aseluokan tai Yleinen-kortin kanssa** (ristikytkentä webwayhin, jotta kahden käden yhdistelmät kukoistavat).
> *(Yleinen-korteilla 2 + 1 tarkoittaa synergiaa vähintään 2 eri aseluokan kortin + 1 muun Yleinen- tai aseluokkakortin kanssa.)*

---

## 4. Aseluokkien identiteetit ja rajat

Jotta aseluokat pysyvät omaleimaisina eivätkä sulaudu toisiinsa:

| Kategoria | Kantama | Vahvuudet | Rajoitteet (mitä EI tee) |
| :--- | :--- | :--- | :--- |
| **Miekka** (`sword`) | `1` | Verenvuoto, teloitus, kriittiset, haavojen lunastus, aggressiivinen tempo | Ei anna isoa puhdasta torjuntaa eikä kaukoiskuja |
| **Kilpi** (`shield`) | `0–1` | Torjunta, vastaisku, tainnutus, käsien heikennys, torjunta → vahinko | Ei ammu kauas, rajallinen puhdas hyökkäys ilman setupia |
| **Sauva** (`staff`) | `0–3` | Loitsut (ohittaa panssarin & Haamujen kestävyyden), tuli/jää, mana, valo, parannus | Ei fyysisiä moni-iskuja |
| **Jousi** (`bow`) | `2–3` | Panssarinläpäisy, moni-iskut, jalkojen rampautus, etäisyyden hallinta (kiting) | Haavoittuva lähietäisyydellä ilman apukortteja |
| **Yleinen** (`null`) | `0–2` | Sillat, liike, korttinosto, veri/mana, varustekunto, yleiset debuffit | Hieman heikompi raaka teho per mana kuin asekorteilla |
| **Rotukortit** (`raceOnly`) | Vaihtelee | Rodun teema (Ihminen: sitkeys/taktiikka) | Saatavilla vain kyseiselle rodulle alussa |

---

## 5. Mana- ja tasapainobudjetti (15 Manaa / vuoro)

Perusmittatikku ilman ehtoja: **~2 vahinkoa tai ~2 torjuntaa per 1 Mana** (esim. `Viilto` 5M = 10 dmg, `Torjuminen` 5M = 10 block).

| Hintaluokka | Rooli vuorossa | Tehobudjetti & Esimerkit |
| :--- | :--- | :--- |
| **0–3 Manaa** | Ketjuttaja / Moottori (mahdollistaa 3–4 kortin vuorot) | Pieni perusarvo, nosto, mana tai ehdollinen efekti. Esim. `Nuoli` (3M = 7 dmg), `Hiekan Heitto` (3M = 4 block + heikennys), `Keskittyminen` (3M = draw 2), `Veriuhri` (0M = -6 HP, +8M). |
| **4–6 Manaa** | Perusrunko (2–3 korttia / vuoro) | Puhdas ~2/M, tai ~1.4–1.6/M + haava/liike/siltabonus. Esim. `Pisto` (4M = 7 dmg + läpäisy + bleed), `Armoton Isku` (5M = 7 dmg, +6 & draw 1 jos haava). |
| **7–9 Manaa** | Voimakortti / Lunastaja (1–2 korttia / vuoro) | Ilman setupia kohtuullinen (~1.4–1.6/M), setupilla **2.5–3.2/M**. Esim. `Teloitus` (8M = 11 → 21 dmg), `Pikasarja` (8M = 3×4 dmg), `Rautamuuri` (7M = 9 block + 6 thorns). |
| **10–12 Manaa** | Huipentuma (vaatii mana-moottoria) | Palkitsee mana-synergiasta (`Sielun Virta`, `Veriuhri`, `Luunopat`). Iso käännekohta taistelussa. |

### Tasapainosääntö (ei korttipäivityksiä)
- **Pelissä ei ole korttipäivityksiä (`+`-versioita)**, joten jokaisen kortin perusarvojen täytyy olla valmiiksi mielekkäitä ja kilpailukykyisiä koko pelin ajan.
- Skaalaus tulee **varusteiden kertoimista** (`Örkin Terä ×1.3`, `Tikari crit ×1.8`, `Rautakilpi ×1.3`, `Tammisauva ×1.25`), **reliikeistä** ja **korttien välisistä synergioista** (webway).

---

## 6. Moottorin tukemat korttikentät (`js/data.js`, `js/deck.js`, `js/combat.js`)

### Valmiiksi tuetut kentät
- **Perus:** `id`, `name`, `type` (`'attack' | 'defense' | 'spell' | 'skill'`), `manaCost`, `range` (`0–3`), `requires` (`'sword' | 'shield' | 'staff' | 'bow' | null`), `raceOnly`, `desc`
- **Vahinko & Torjunta:** `dmg`, `hits`, `bonusHitsPerWound`, `dmgPerWound`, `ifLitBonusDmg`, `thornsDmgMult`, `damageType` (`'physical' | 'fire' | 'frost' | 'arcane'`), `pierceArmor`, `dmgFromBlock`, `block`, `nextBlockBoost`, `thorns`
- **Resurssit & Tuki:** `heal`, `gainMana`, `manaPerWound`, `manaPerBlock` (`{ per, max }`), `draw`, `selfDmg`, `lightTurns`, `repairAll`
- **Buffit & Ehdolliset bonukset:** `spellBoost`, `nextDmgBoost`, `bleedBonus`, `debuffBonus`, `debuffDraw`, `lowHpBonus`, `ifHasBlock` (`{ bonusDmg, gainMana, inflict }`), `ifMinBlock` (`{ min, inflict }`), `ifTargetWound` (`{ wound, bonusDmg, block, inflict }`), `ifMinDist` (`{ dist, bonusDmg, gainMana }`)
- **Haavat (`inflict`):** `{ bleeding: N, stunned: N, crippled_legs: N, crippled_arms: N }`
- **Sijainti:** `pushToDist`, `pushSteps`, `wallSlam` (`{ dmg, inflict }`), `stepBack`, `dashToEnemy`

### Hyödyllisiä uusia synergiakoukkuja (kun laajennetaan moottoria)
Näillä pienillä lisäyksillä `combat.js`:ään / `deck.js`:ään saadaan webwaysta entistä rikkaampi:
- `cardsPlayedThisTurn` — laskuri vuoron aikana pelatuille korteille (*Virta*-pilari / kombo-lunastajat).
- `cleaveAllAdjacent` / `aoeRange` — osuu kaikkiin viereisiin / läheisiin vihollisiin (vastaus hämähäkkilaumoihin).
- `curePoison` — poistaa myrkyn pelaajalta (*Veri & Valo* -pilari).

---

## 7. Korttitekstien kirjoitusohje (`desc`)

Korttien tekstien tulee olla **yhdellä silmäyksellä ymmärrettäviä** myös uudelle pelaajalle ilman arvailua.

### 7.1 Rivirakenne (`\n`)
Jaa efektit selkeästi omille riveilleen `\n`-rivinvaihdoilla (tavoite **1–3 riviä**, jotta teksti mahtuu siististi kääröön):
1. **Rivi 1 — Pääefekti:** Kortin välitön ydintoiminto (`{dmg} vahinkoa`, `+{block} torjuntaa`, `Nosta {draw} korttia`, `Paranna +{heal} HP`).
2. **Rivi 2+ — Lisäefekti tai ehto:** Haavat, liike, buffit tai `Jos ...:`-bonukset omilla riveillään.
3. **Sulkuhuomautus (`(...)`):** Jos koko rivi alkaa sululla, kortin renderöijä (`formatCardDescHtml`) tyylittelee sen kevyemmäksi seliteriviksi (esim. `(ohittaa panssarin)` tai `(nykyisen torjuntasi verran)`).

### 7.2 Ehdot aina muodossa `Jos ...:`
- Kirjoita jokainen ehdollinen bonus **omalle rivilleen** muodossa `Jos <ehto>: <palkinto>`.
- `formatCardDescHtml` (`js/main.js`) tunnistaa `Jos `-alkuiset rivit automaattisesti, piirtää niille korostetun ehtolaatikon ja lihavoi `Jos ...:`-osan.
- **Vältä epäselvää sähketyyliä:**
  - ✅ `Jos kohde vuotaa/palaa: +10 vah.` *(❌ `Vuotavaan +10.`)*
  - ✅ `Jos haava: +6 vah. & nosta 1` *(❌ `Haavaan +6 ja nosta 1.`)*
  - ✅ `Jos torjuntaa: +3 manaa` *(❌ `Torjunnalla +3 manaa.`)*
  - ✅ `Jos 2+ ruudun päässä: +4 manaa` *(❌ `2+ ruutua: +4 manaa.`)*
  - ✅ `Jos HP ≤ 50%: +8 vahinkoa` *(❌ `Alle puolet elämästä: +8.`)*
  - ✅ `Jos seinään: +7 vah. & Tainnutus` *(❌ `Seinään: +7 ja tainnutus.`)*

### 7.3 Yksiköt ja termien selkeys
- **Aina selkeä yksikkö mukaan:** `HP`, `vahinkoa` / `vah.`, `torjuntaa` / `torj.`, `manaa`, `kortti`/`korttia`, `ruutu`/`ruutua`, `v` / `vuoroa`.
- **Käytä dynaamisia paikkamerkkejä:** `{dmg}`, `{block}`, `{heal}`, `{gainMana}`, `{draw}` (päivittyvät automaattisesti varusteiden ja buffien mukaan). Numerot (`2× 6`, `+10`, `-40%`, `3v`, `4/v`) korostetaan automaattisesti.
- **Ei emojeita eikä `[key]`-lyhenteitä tekstiin** — kirjoita selkeää suomea ja selitä harvinaisempi tila suluissa silloin kun tilaa on:
  - Panssarinläpäisy: `Ohittaa panssarin` *(ei pelkkä `läpäisy`)*
  - Verenvuoto / Palo: `Verenvuoto 3v (4/v)` tai `Palo 2v (4 vah./v)`
  - Rampa: `Rampa 2v (hidas liike)` tai `Rampa 2v (hidas)`
  - Heikennys: `Heikennys 2v (-40% isku)`
  - Tainnutus: `Tainnutus 1v (menettää vuoron)` *(tiiviimmin `Tainnutus 1v` 3-rivisissä korteissa)*
  - Vastaisku: `+6 Vastaisku (lyö takaisin)` / `+4 Vastaisku`
  - Työntö: erottele tarkasti `pushToDist: 2` (`Työnnä 2 ruudun päähän`) vs. `pushSteps: 1` (`työnnä 1 ruutu`).

### 7.4 Hover-tietoruutu ja termisanasto
- Kun hiiri viedään kortin päälle, kelluva tietoruutu (`showCardTooltip` / `collectCardKeywords` tiedostossa `js/main.js`) näyttää kortin täyden tekstin ja listaa automaattisesti selitykset (`DF.KEYWORD_META`, `js/data.js`) kaikille kortin datakenttien mukaisille termeille.
- Jos lisäät täysin uuden mekaniikan tai tilan, lisää sen selitys `DF.KEYWORD_META`:aan (`js/data.js`) ja tunnistus `collectCardKeywords`-funktioon (`js/main.js`).

### 7.5 Esimerkkejä hyvistä korttiteksteistä
```js
pisto:               '{dmg} vahinkoa\nOhittaa panssarin\nVerenvuoto 3v (4/v)'
teloitus:            '{dmg} vahinkoa\nJos kohde vuotaa/palaa: +10 vah.'
huurreloukku:        '{dmg} jäävahinkoa\nJos Rampa: Tainnutus 1v & +5 torj.'
kilpityonto:         '+{block} torjuntaa\nTyönnä 2 ruudun päähän\nJos seinään: 8 vahinkoa'
epaatoivoinen_isku:  '{dmg} vahinkoa\nJos HP ≤ 50%: +8 vahinkoa'
```

---

## 8. Tarkistuslista ennen uuden kortin lisäämistä

- [ ] **Pilarit:** Mihin 1–2 pilariin kortti kytkeytyy?
- [ ] **Rooli:** Onko se selkeästi Alustaja, Lunastaja, Silta vai Moottori?
- [ ] **2 + 1 -synergiasääntö:** Nimeä konkreettisesti **2 oman aseluokan korttia** + **1 toisen aseen tai Yleinen-kortti**, joiden kanssa tämä kortti synergisoi.
- [ ] **Ristisynergia:** Toimiiko se hyvin vähintään **kahden eri aseparin** kanssa?
- [ ] **Identiteetti:** Kunnioittaako se aseluokkansa rajoja (kantama, vahvuudet)?
- [ ] **Tasapaino:** Sopiiko manahinta 15 Manan vuoroon ja ~2 arvoa/mana -peruslinjaan ilman päivityksiä?
- [ ] **Korttiteksti (`desc`):** Noudattaako osion 7 kirjoitusohjetta (1–3 riviä `\n`-jaolla, ehdot `Jos ...:`-muodossa, selkeät yksiköt, `{dmg}`/`{block}`/`{heal}`/`{gainMana}`/`{draw}`-paikkamerkit, ei emojeita)?
- [ ] **Hover-sanasto:** Tunnistaako `collectCardKeywords` (`js/main.js`) kaikki kortin käyttämät termit?
- [ ] **Pool:** Onko kortti lisätty `DF.DRAFT_POOL`-listaan (ellei rotukortti)?

---

## 9. Taikaesineiden (Reliikkien) suunnittelu — Sama Synergia-Webway

Kaikkien uusien **taikaesineiden (reliikkien)** tulee noudattaa samaa **Synergia-Webway**-filosofiaa kuin korttien. Reliikit eivät ole erillisiä irrallisia stat-bonuksia, vaan **pysyviä webway-solmuja**, jotka liimaavat kortit, aseluokat, selviytymisen ja DayZ-reppuhallinnan yhteen.

### 9.1 Reliikkien 2 + 1 -synergiasääntö
Uusi taikaesine **ei saa olla pelkkä staattinen "+X vahinkoa / +X panssaria" -esine**. Jokaisen uuden taikaesineen tulee:
1. Kytkeytyä **1–2 yhteiseen synergiapilariin** (Haavat, Bastioni, Sijainti & Tempo, Virta, Veri & Valo) — mieluiten toimien **Siltana** kahden pilarin tai taistelun ja selviytymisen välillä (esim. *Verimalja*: Haavat → HP & Jano; *Hiilensilmä*: Moni-iskut/Virta → Tuli & Valo).
2. **Synergisoida vähintään 2 eri aseluokan korttien kanssa** (jotta reliikki avaa uusia 2-käden yhdistelmiä eikä lukitu vain yhteen aseeseen).
3. **Synergisoida vähintään 1 muun taikaesineen tai korttiroolin (Alustaja / Lunastaja / Moottori) kanssa** (esim. *Luunopat* ↔ *Tyhjyyden Epäjumala* / *Tikari*; *Peilikiven Siru* ↔ *Rautamuuri* / *Bastioni*).

### 9.2 Reliikkien 4 roolia
- **Alustaja:** Luo tilan, jota kortit lunastavat (esim. *Hiilensilmä* tarjoaa pysyvän `[light]`-tilan, tai reliikki joka levittää haavoja/torjuntaa).
- **Lunastaja:** Palkitsee tietyn pilarin toteuttamisesta (esim. *Verimalja* palkitsee haavoista, *Luunopat* kriittisistä osumista, *Tyhjyyden Epäjumala* muiden reliikkien keräämisestä).
- **Silta:** Kääntää yhden pilarin toiseksi tai kytkee taistelun selviytymiseen (esim. torjunta → mana, liike → vahinko, haavat → jano/HP, heijastus → varustekunto).
- **Moottori:** Parantaa pakkavirtaa, manataloutta, kriittisyyttä tai varusteiden kestävyyttä.

### 9.3 DayZ-ruudukkokoko = Reliikin "Manahinta" (Tilabudjetti)
Koska taikaesineet vievät oikeaa fyysistä tilaa takista, vyöstä tai repusta (pois ruoalta, juomilta ja varavarusteilta), **ruudukkoko (`w × h`) toimii reliikin hintana**:

| Koko | Ruutuja | Mahtuvuus | Tehobudjetti & Esimerkit |
| :--- | :--- | :--- | :--- |
| **`1×1`** | 1 | Vyö, taskut, reppu | Pieni, terävä triggeri tai moottorikipinä; helppo pinota. Esim. *Hiilensilmä*, *Luunopat*. |
| **`1×2` / `2×1`** | 2 | Taskut, reppu (ei 1-riviseen vyöhön pystyssä) | Vahva silta- tai puolustusvaikutus, selkeä suunta buildille. Esim. *Peilikiven Siru*. |
| **`2×2`** | 4 | Taskut (4×2), reppu | Iso rakennuspalikka tai vahva elinvoima-/selviytymissilta. Esim. *Verimalja*. |
| **`2×3`** | 6 | Vain reppu (vie yli kolmanneksen perusrepusta!) | Huipentuma ("capstone"), joka määrittelee koko reppustrategian ja skaalaa koko buildia. Esim. *Tyhjyyden Epäjumala*. |

### 9.4 Pinoutuvuus (Isaac-sääntö)
- **Jokaisen taikaesineen täytyy pinoutua rajattomasti:** 2. ja 3. kappale samasta reliikistä ei saa koskaan olla "kuollut" duplikaatti.
- Käytä joko **lineaarista skaalausta** (`+6 HP × N`, `+12 tulivahinkoa × N`), **multiplikatiivista/eksponentiaalista skaalausta** (`0.5^N` kuluminen), tai **pehmeää kattoa + toissijaista lineaarista bonusta** (kuten *Peilikiven Siru*: heijastus kattoon 95 % + kulumissuoja jatkaa tehostumistaan).
- Jos reliikki antaa binäärisen tilan (esim. *Hiilensilmä* → pysyvä valo), sillä täytyy **aina** olla myös pinoutuva numeerinen pääefekti (`+12 tulivahinkoa × N`).

### 9.5 Tarkistuslista ennen uuden taikaesineen lisäämistä
- [ ] **Pilarit:** Mihin 1–2 synergiapilariin reliikki kytkeytyy?
- [ ] **Rooli:** Onko se selkeästi Alustaja, Lunastaja, Silta vai Moottori?
- [ ] **2 + 1 -sääntö:** Nimeä konkreettisesti **≥2 aseluokkaa** (ja niiden kortteja) + **≥1 muu taikaesine**, joiden kanssa reliikki synergisoi.
- [ ] **Ristisynergia:** Vahvistaako se vähintään **kahta eri aseparia**?
- [ ] **DayZ-tilabudjetti:** Vastaako koko (`1×1`, `1×2`, `2×2`, `2×3`) reliikin voimaa ja luoko se kiinnostavan valinnan repputilasta?
- [ ] **Pinoutuvuus:** Onko 2–3 kopion kantaminen aidosti hyödyllistä ja tasapainoista?
- [ ] **Tekniset kytkennät:**
  - `DF.ITEMS` (`category: 'relic'`, `relicId`, `w`, `h`, `icon`, `desc`) ja `DF.RELIC_POOL` (`js/data.js`)
  - Laskenta `DF.Inventory.getMagicBonuses` (`js/inventory.js`)
  - Vaikutus ja loki-/efektitapahtumat (`js/combat.js`, ja tarvittaessa `js/raycaster.js` / `js/audio.js`)
  - Lyhyt nimi HUD-reliikkilistaukseen (`js/main.js`)
  - 32×32 pikselikuvake + `addArcaneGlow` (`js/textures.js`)

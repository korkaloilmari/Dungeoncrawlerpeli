// Visual, data-driven in-game tutorial for Kryptblight.
// MAINTENANCE NOTE: Keep DF.Tutorial.PAGES updated whenever core mechanics,
// controls, enemies, or systems change. Visuals pull live icons/sprites/stats
// from DF.ITEMS, DF.STARTER_WEAPONS, DF.MONSTERS, DF.RELIC_IDS, and DF.Textures
// so numerical and art updates stay automatically in sync.
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var STORAGE_SEEN_KEY = 'kryptblight_tutorial_seen_v1';
  var state = {
    pageIndex: 0
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function iconUrl(iconKey) {
    if (!DF.Textures) return '';
    if (!DF.Textures.initialized) DF.Textures.init();
    return DF.Textures.getIconDataUrl(iconKey || 'sword');
  }

  function spriteUrl(spriteKey) {
    if (!DF.Textures) return '';
    if (!DF.Textures.initialized) DF.Textures.init();
    var sp = DF.Textures.sprites && DF.Textures.sprites[spriteKey];
    if (!sp || !sp.toDataURL) return '';
    if (!DF.Textures._tutSpriteCache) DF.Textures._tutSpriteCache = {};
    if (!DF.Textures._tutSpriteCache[spriteKey]) {
      DF.Textures._tutSpriteCache[spriteKey] = sp.toDataURL('image/png');
    }
    return DF.Textures._tutSpriteCache[spriteKey];
  }

  function hasSeenTutorial() {
    try {
      return window.localStorage.getItem(STORAGE_SEEN_KEY) === '1';
    } catch (err) {
      return true;
    }
  }

  function markTutorialSeen() {
    try {
      window.localStorage.setItem(STORAGE_SEEN_KEY, '1');
    } catch (err) {
      // ignore storage errors
    }
  }

  // ===================== VISUAL PAGE BUILDERS =====================

  function renderBasicsVisual() {
    var chestSrc = spriteUrl('chest_closed');
    var lootSrc = spriteUrl('loot');
    var stairsSrc = spriteUrl('stairs');

    return (
      '<div class="tut-visual-split">' +
        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">Liike &amp; Vuorot</div>' +
          '<div class="tut-keygrid">' +
            '<div class="tut-keyrow">' +
              '<span class="tut-key">Q<small>Vasen</small></span>' +
              '<span class="tut-key is-accent">W<small>Eteen</small></span>' +
              '<span class="tut-key">E<small>Oikea</small></span>' +
            '</div>' +
            '<div class="tut-keyrow">' +
              '<span class="tut-key">A<small>Käänny</small></span>' +
              '<span class="tut-key">S<small>Taakse</small></span>' +
              '<span class="tut-key">D<small>Käänny</small></span>' +
            '</div>' +
            '<div class="tut-keyrow tut-keyrow-wide">' +
              '<span class="tut-key is-gold">F<small>Tutki / Portaat</small></span>' +
              '<span class="tut-key is-crimson">SPACE<small>Lopeta vuoro</small></span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">Luolaston kohteet (paina F)</div>' +
          '<div class="tut-obj-row">' +
            '<div class="tut-obj-card">' +
              (chestSrc ? '<img class="tut-sprite" src="' + chestSrc + '" alt="Arkku" />' : '') +
              '<div class="tut-obj-name">Arkku</div>' +
              '<div class="tut-obj-sub">Varusteita &amp; reliikkejä</div>' +
            '</div>' +
            '<div class="tut-obj-card">' +
              (lootSrc ? '<img class="tut-sprite" src="' + lootSrc + '" alt="Saalis" />' : '') +
              '<div class="tut-obj-name">Saalis</div>' +
              '<div class="tut-obj-sub">Kaatuneiden esineet</div>' +
            '</div>' +
            '<div class="tut-obj-card">' +
              (stairsSrc ? '<img class="tut-sprite" src="' + stairsSrc + '" alt="Portaat" />' : '') +
              '<div class="tut-obj-name">Portaat</div>' +
              '<div class="tut-obj-sub">Seuraava kerros</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderWeaponsCardsVisual() {
    var starters = DF.STARTER_WEAPONS || [];
    var weaponCardsHtml = '';
    for (var i = 0; i < starters.length; i++) {
      var sw = starters[i];
      var tpl = DF.ITEMS && DF.ITEMS[sw.itemId];
      if (!tpl) continue;
      var catName = (DF.WEAPON_CATEGORIES && tpl.weaponCategory && DF.WEAPON_CATEGORIES[tpl.weaponCategory])
        ? DF.WEAPON_CATEGORIES[tpl.weaponCategory].name
        : '';
      weaponCardsHtml +=
        '<div class="tut-weapon-chip">' +
          '<img class="tut-icon" src="' + iconUrl(tpl.icon) + '" alt="' + esc(tpl.name) + '" />' +
          '<div class="tut-weapon-meta">' +
            '<strong>' + esc(catName) + '</strong>' +
            '<span>' + esc(tpl.name) + '</span>' +
          '</div>' +
        '</div>';
    }

    var sampleCard = DF.Deck ? DF.Deck.getTemplateCardStats('pisto') : null;
    var sampleArt = (DF.Textures && DF.Textures.getCardArtDataUrl) ? DF.Textures.getCardArtDataUrl('pisto') : '';

    return (
      '<div class="tut-visual-split">' +
        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">4 Asekategoriaa (valitset 2 alussa)</div>' +
          '<div class="tut-weapon-grid">' + weaponCardsHtml + '</div>' +
          '<div class="tut-diagram-note">Löydät pelin aikana vain valitsemiesi kategorioiden aseita ja kortteja (sekä yleisiä kortteja).</div>' +
        '</div>' +

        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">Kortin rakenne</div>' +
          '<div class="tut-card-anatomy">' +
            '<div class="tut-mini-card">' +
              '<div class="tut-mc-mana">' + (sampleCard ? sampleCard.manaCost : 4) + '</div>' +
              '<div class="tut-mc-title">' + esc(sampleCard ? sampleCard.name : 'Pisto') + '</div>' +
              '<div class="tut-mc-art">' +
                (sampleArt ? '<img src="' + sampleArt + '" alt="" />' : '') +
                '<div class="tut-mc-req">MIEKKA</div>' +
              '</div>' +
              '<div class="tut-mc-desc">' + esc(sampleCard ? sampleCard.desc : '7 vahinkoa, läpäisy. Verenvuoto 3 vuoroa.') + '</div>' +
              '<div class="tut-mc-foot"><span>KANTAMA: ' + (sampleCard ? sampleCard.range : 1) + '</span><span>[1]</span></div>' +
            '</div>' +
            '<div class="tut-callouts">' +
              '<div class="tut-callout"><span class="tut-dot is-mana"></span><strong>Manahinta:</strong> Täyttyy 15:een joka vuoro.</div>' +
              '<div class="tut-callout"><span class="tut-dot is-req"></span><strong>Vaadittu ase:</strong> Pidä ehjä ase kädessä.</div>' +
              '<div class="tut-callout"><span class="tut-dot is-desc"></span><strong>Vaikutus:</strong> Skaalautuu paremmilla aseilla.</div>' +
              '<div class="tut-callout"><span class="tut-dot is-range"></span><strong>Kantama:</strong> 0 = itseesi, 1 = viereen, 2–3 = kauas.</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderCombatIntentsVisual() {
    return (
      '<div class="tut-diagram-box">' +
        '<div class="tut-diagram-title">Vihollisten aikomukset ja vahinkolasku</div>' +
        '<div class="tut-intent-showcase">' +
          '<div class="tut-intent-demo">' +
            '<div class="enemy-intent-badge tut-static-badge kind-attack">' +
              '<div class="ei-head"><span class="ei-action">HYÖKKÄÄ</span></div>' +
              '<div class="ei-detail"><span class="ei-math">14 - 3 - 5 = </span><span class="ei-res">6</span></div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Lasku:</strong> Raakavahinko (14) − panssari (3) − torjunta (5) = <strong>6 vahinkoa</strong>.</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-intent-badge tut-static-badge kind-attack">' +
              '<div class="ei-head"><span class="ei-action">HYÖKKÄÄ</span></div>' +
              '<div class="ei-detail"><span class="ei-math">10 - 3 - 7 = </span><span class="ei-res is-zero">0</span></div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Täysi torjunta:</strong> Vihreä <strong>0</strong> tarkoittaa, ettet ota yhtään vahinkoa!</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-intent-badge tut-static-badge kind-defend">' +
              '<div class="ei-head"><span class="ei-action">PUOLUSTAA</span><span class="ei-block">Suoja 10</span></div>' +
              '<div class="ei-detail">+10 suojaa</div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Suojaus:</strong> Vihollinen saa sinisen suojapalkin, joka imee seuraavan iskun vahinkoa.</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-intent-badge tut-static-badge kind-bull_rush">' +
              '<div class="ei-head"><span class="ei-action">RYNNÄKKÖ!!</span></div>' +
              '<div class="ei-detail"><span class="ei-math">30 - 4 = </span><span class="ei-res">26</span></div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Vaarallinen isku:</strong> Punainen tai sykkivä kyltti — torju kovaa tai väistä sivuun!</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-intent-badge tut-static-badge kind-stunned">' +
              '<div class="ei-head"><span class="ei-action">TAINNOKSISSA</span></div>' +
              '<div class="ei-detail">Menettää vuoron (1v)</div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Tainnutettu:</strong> Vihollinen ei hyökkää eikä liiku tänä vuorona.</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-effect-badge tut-static-badge effect-bleeding">' +
              '<div class="ee-head">' +
                (DF.Textures && DF.Textures.getKeywordIconDataUrl ? '<img class="ee-icon" src="' + DF.Textures.getKeywordIconDataUrl('bleed') + '" alt="" />' : '') +
                '<span class="ee-name">VERENVUOTO</span><span class="ee-turns">3v</span>' +
              '</div>' +
              '<div class="ee-desc">-4 HP / vuoro</div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Haava / Verenvuoto:</strong> Tekee 4 vahinkoa vihollisen jokaisen vuoron alussa.</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-effect-badge tut-static-badge effect-crippled_legs">' +
              '<div class="ee-head">' +
                (DF.Textures && DF.Textures.getKeywordIconDataUrl ? '<img class="ee-icon" src="' + DF.Textures.getKeywordIconDataUrl('cripple_legs') + '" alt="" />' : '') +
                '<span class="ee-name">RAMPA</span><span class="ee-turns">2v</span>' +
              '</div>' +
              '<div class="ee-desc">Liikkuu joka 2. vuoro</div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Rampa:</strong> Vihollinen etenee vain joka toinen vuoro — helppo pitää etäisyys!</div>' +
          '</div>' +

          '<div class="tut-intent-demo">' +
            '<div class="enemy-effect-badge tut-static-badge effect-crippled_arms">' +
              '<div class="ee-head">' +
                (DF.Textures && DF.Textures.getKeywordIconDataUrl ? '<img class="ee-icon" src="' + DF.Textures.getKeywordIconDataUrl('cripple_arms') + '" alt="" />' : '') +
                '<span class="ee-name">HEIKENTYNYT</span><span class="ee-turns">2v</span>' +
              '</div>' +
              '<div class="ee-desc">-40% vahinko</div>' +
            '</div>' +
            '<div class="tut-intent-explain"><strong>Heikentynyt:</strong> Vähentää vihollisen hyökkäysten vahinkoa 40%.</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderEnemiesVisual() {
    var list = [
      { id: 'orc', sprite: 'orc', tip: 'Kova lähitaistelija ja vahva panssari.' },
      { id: 'skeleton', sprite: 'skeleton', tip: 'Ampuu nuolia 2 ruudun päästä.' },
      { id: 'spider', sprite: 'spider', tip: 'Myrkyttää osumalla ja synnyttää joka 3. vuoro minihämähäkin.' },
      { id: 'ghost', sprite: 'ghost', tip: 'Näkymätön yli 2 ruudun päässä. Puolittaa tavallisen fyysisen vahingon (loitsut ja läpäisy tehoavat!) ja imee manaa.' },
      { id: 'boss_minotaur', sprite: 'boss_minotaur', tip: 'Joka 3. kerroksen pomo! Väistä suora rynnäkkö sivuun, niin se törmää seinään ja tainnuttuu.' }
    ];

    var cardsHtml = '';
    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      var m = DF.MONSTERS && DF.MONSTERS[entry.id];
      if (!m) continue;
      var src = spriteUrl(entry.sprite);
      var bossCls = m.isBoss ? ' is-boss' : '';
      cardsHtml +=
        '<div class="tut-enemy-card' + bossCls + '">' +
          '<div class="tut-enemy-art">' + (src ? '<img src="' + src + '" alt="' + esc(m.name) + '" />' : '') + '</div>' +
          '<div class="tut-enemy-info">' +
            '<div class="tut-enemy-name">' + esc(m.name) + (m.isBoss ? ' <span class="tut-boss-tag">POMO</span>' : '') + '</div>' +
            '<div class="tut-enemy-stats">Elämä ' + m.baseHp + ' • Vahinko ' + m.baseDmgMin + '–' + m.baseDmgMax + ' • Panssari ' + m.baseArmor + '</div>' +
            '<div class="tut-enemy-tip">' + esc(entry.tip) + '</div>' +
          '</div>' +
        '</div>';
    }

    return (
      '<div class="tut-diagram-box">' +
        '<div class="tut-diagram-title">Luolaston hirviöt (1. kerroksen perusarvot)</div>' +
        '<div class="tut-enemy-grid">' + cardsHtml + '</div>' +
      '</div>'
    );
  }

  function renderInventoryRelicsVisual() {
    var relicIds = DF.RELIC_IDS || [];
    var relicsHtml = '';
    for (var i = 0; i < relicIds.length; i++) {
      var r = DF.ITEMS && DF.ITEMS[relicIds[i]];
      if (!r) continue;
      var shortDesc = (r.desc || '').replace(/^TAIKAESINE\s*\([^)]+\):\s*/i, '');
      relicsHtml +=
        '<div class="tut-relic-row">' +
          '<img class="tut-icon" src="' + iconUrl(r.icon) + '" alt="' + esc(r.name) + '" />' +
          '<div class="tut-relic-meta">' +
            '<strong>' + esc(r.name) + ' (' + r.w + '×' + r.h + ')</strong>' +
            '<span>' + esc(shortDesc) + '</span>' +
          '</div>' +
        '</div>';
    }

    return (
      '<div class="tut-visual-split">' +
        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">Ruudukkoreppu (avaa I, käännä R)</div>' +
          '<div class="tut-mini-grid">' +
            '<div class="tut-grid-item" style="grid-column:1/2;grid-row:1/4;">' +
              '<img src="' + iconUrl('sword') + '" alt="" /><span>1×3</span>' +
            '</div>' +
            '<div class="tut-grid-item" style="grid-column:2/4;grid-row:1/3;">' +
              '<img src="' + iconUrl('shield_wood') + '" alt="" /><span>2×2</span>' +
            '</div>' +
            '<div class="tut-grid-item is-relic" style="grid-column:2/4;grid-row:3/5;">' +
              '<img src="' + iconUrl('relic_chalice') + '" alt="" /><span>Reliikki</span>' +
            '</div>' +
            '<div class="tut-grid-item" style="grid-column:4/5;grid-row:1/2;">' +
              '<img src="' + iconUrl('potion_hp') + '" alt="" /><span>1×1</span>' +
            '</div>' +
            '<div class="tut-grid-item" style="grid-column:4/5;grid-row:2/4;">' +
              '<img src="' + iconUrl('torch') + '" alt="" /><span>Soihtu</span>' +
            '</div>' +
          '</div>' +
          '<div class="tut-diagram-note">Parempi takki ja reppu antavat lisää ruutuja. Varusteet kuluvat käytössä — korjaa Korjaussarjalla!</div>' +
        '</div>' +

        '<div class="tut-diagram-box">' +
          '<div class="tut-diagram-title">Taikaesineet (pinoutuvat repussa!)</div>' +
          '<div class="tut-relic-list">' + relicsHtml + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderControlsVisual() {
    var bindings = [
      ['W / A / S / D', 'Liiku eteen/taakse ja käänny (nuolinäppäimet toimivat myös)'],
      ['Q / E', 'Sivuaskel vasemmalle ja oikealle (hyödyllinen väistäessä!)'],
      ['1 – 8', 'Pelaa vastaava kortti kädestäsi'],
      ['Space', 'Lopeta vuoro (uudet 5 korttia, täysi Mana, viholliset toimivat)'],
      ['F / Enter', 'Avaa arkku, poimi saalis tai laskeudu portaat'],
      ['I / Tab', 'Avaa ja sulje Reppu & varusteet (R kääntää esineen)'],
      ['K', 'Avaa Pakka (siirrä kortteja aktiivipakan ja varaston välillä)'],
      ['C', 'Avaa kaikki pelin kortit ja avainsanat'],
      ['M', 'Äänet päälle / pois'],
      ['H', 'Avaa ja sulje tämä tutoriaali'],
      ['Esc', 'Sulje ikkuna tai avaa pelin valikko (tallennus & alkuvalikko)']
    ];

    var rowsHtml = '';
    for (var i = 0; i < bindings.length; i++) {
      rowsHtml +=
        '<div class="tut-bind-row">' +
          '<span class="tut-bind-key">' + esc(bindings[i][0]) + '</span>' +
          '<span class="tut-bind-desc">' + esc(bindings[i][1]) + '</span>' +
        '</div>';
    }

    return (
      '<div class="tut-diagram-box">' +
        '<div class="tut-diagram-title">Kaikki pikanäppäimet</div>' +
        '<div class="tut-bind-grid">' + rowsHtml + '</div>' +
      '</div>'
    );
  }

  // ===================== TUTORIAL PAGES REGISTRY =====================
  // Add, reorder, or edit entries here as new mechanics are added to Kryptblight.
  var PAGES = [
    {
      id: 'basics',
      tab: '1. Perusteet',
      title: 'Selviydy syvyyksissä',
      subtitle: 'Kryptblight on vuoropohjainen luolastoseikkailu ja korttipeli',
      renderVisual: renderBasicsVisual,
      points: [
        '<strong>Liikkuminen ja kääntyminen:</strong> Askel ruudusta toiseen kuluttaa vuoron, mutta kääntyminen (A/D) on ilmaista. Liikkuessasi korttikätesi pysyy samana.',
        '<strong>Vuoron lopetus (Space):</strong> Saat takaisin täyden Manan (15), vedät 5 uutta korttia ja kaikki heränneet viholliset toteuttavat aikomuksensa.',
        '<strong>Eteneminen:</strong> Tutki arkut ja löydä portaat seuraavaan kerrokseen painamalla <strong>F</strong>. Joka 3. kerroksessa portaat ovat lukossa, kunnes kukistat pomon.'
      ]
    },
    {
      id: 'weapons_cards',
      tab: '2. Aseet & Kortit',
      title: 'Kaksi kättä ja pakkarakennus',
      subtitle: 'Varusteesi ja korttisi ruokkivat toisiaan',
      renderVisual: renderWeaponsCardsVisual,
      points: [
        '<strong>Valitsemasi 2 asekategoriaa:</strong> Alussa valitset aseet oikeaan ja vasempaan käteen. Koko pelin ajan löydät ja saat korttipalkintoina vain näiden kategorioiden aseita ja kortteja (sekä yleisiä kortteja).',
        '<strong>Korttien pelaaminen:</strong> Klikkaa korttia tai paina <strong>1–8</strong>. Asekortti vaatii vastaavan ehjän aseen jommassakummassa kädessä.',
        '<strong>Pakan muokkaus (K):</strong> Voit siirtää ylimääräisiä kortteja varastoon pitämään pakkasi tiukkana ja terävänä (vähintään 15 korttia aktiivisena).'
      ]
    },
    {
      id: 'combat_intents',
      tab: '3. Taistelu',
      title: 'Lue vihollisten aikomukset',
      subtitle: 'Näet aina etukäteen, mitä vihollinen aikoo tehdä seuraavaksi',
      renderVisual: renderCombatIntentsVisual,
      points: [
        '<strong>Tarkka vahinkolasku:</strong> Vihollisen päällä näkyy suoraan lasku <em>raakavahinko − panssari − torjunta = lopputulos</em>. Luku päivittyy heti, kun pelaat torjuntakortteja.',
        '<strong>Vapaalyönti:</strong> Jos kävelet suoraan pois viereisen hyökkäävän vihollisen luota, se pääsee lyömään selkääsi. Käytä työntöä, tainnutusta tai perääntymiskortteja turvalliseen irtautumiseen!',
        '<strong>Haavat ja tilat:</strong> <em>Verenvuoto/Palo</em> tekee 4 vahinkoa vuorossa, <em>Rampa</em> puolittaa vihollisen liikkumisen, <em>Heikennys</em> pudottaa sen iskuvahinkoa 40 % ja <em>Tainnutus</em> vie koko vuoron.'
      ]
    },
    {
      id: 'enemies',
      tab: '4. Viholliset',
      title: 'Tunne vihollisesi',
      subtitle: 'Kerroksissa on vähemmän vihollisia, mutta jokainen niistä on vaarallinen',
      renderVisual: renderEnemiesVisual,
      points: [
        '<strong>Etäisyys ratkaisee:</strong> Pidä lähitaistelijat kaukana jousella tai jääloitsuilla, ja mene lähelle luurankoja.',
        '<strong>Haamut ja myrkky:</strong> Haamu puolittaa tavallisen fyysisen vahingon, mutta loitsut ja panssarin läpäisy tehoavat täysillä. Hämähäkin myrkky puree vain jos isku menee torjuntasi läpi.',
        '<strong>Kryptan Minotauri:</strong> Kun Minotauri lataa rynnäkön, väistä sivulle (Q/E) tai kulman taakse — se murskaa itsensä kiviseinään ja tainnuttuu!'
      ]
    },
    {
      id: 'inventory_relics',
      tab: '5. Reppu & Reliikit',
      title: 'Hallitse tilaa ja selviä hengissä',
      subtitle: 'Jokainen esine vie oikeaa ruudukkotilaa takissasi, vyössäsi ja repussasi',
      renderVisual: renderInventoryRelicsVisual,
      points: [
        '<strong>Repun käyttö (I):</strong> Vedä esineitä ruudukkoon tai käsiisi ja käännä niitä raahatessa näppäimellä <strong>R</strong>. Syö ja juo klikkaamalla kulutusesineitä.',
        '<strong>Kestävyys &amp; Valo:</strong> Aseet, kilvet ja takki kuluvat taistelussa. Korjaa ne Korjaussarjalla ennen kuin ne hajoavat! Pidä soihtua tai valoloitsua, jotta näet pimeydessä.',
        '<strong>Taikaesineet (Reliikit):</strong> Reliikit vievät tilaa repusta, mutta antavat voimakkaita passiivisia bonuksia ja pinoutuvat rajattomasti!'
      ]
    },
    {
      id: 'controls',
      tab: '6. Näppäimet',
      title: 'Pikanäppäimet ja valikot',
      subtitle: 'Palaa tähän oppaaseen milloin tahansa näppäimellä H',
      renderVisual: renderControlsVisual,
      points: [
        '<strong>Esc-valikko:</strong> Pelin aikana <strong>Esc</strong> avaa valikon, josta voit pikatallentaa, avata tallennuspaikat tai palata alkuvalikkoon.',
        '<strong>Korttikirja (C):</strong> Voit selata kaikkia pelin kortteja ja avainsanoja milloin tahansa myös päävalikosta.'
      ]
    }
  ];

  function renderModal() {
    var tabsEl = document.getElementById('tutorial-tabs');
    var titleEl = document.getElementById('tutorial-page-title');
    var subEl = document.getElementById('tutorial-page-sub');
    var visualEl = document.getElementById('tutorial-visual');
    var pointsEl = document.getElementById('tutorial-points');
    var counterEl = document.getElementById('tutorial-counter');
    var prevBtn = document.getElementById('btn-tut-prev');
    var nextBtn = document.getElementById('btn-tut-next');

    if (!tabsEl || !visualEl || !pointsEl) return;

    state.pageIndex = Math.max(0, Math.min(PAGES.length - 1, state.pageIndex));
    var page = PAGES[state.pageIndex];

    // Step tabs
    tabsEl.innerHTML = '';
    for (var i = 0; i < PAGES.length; i++) {
      (function (idx, pg) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tut-tab-btn' + (idx === state.pageIndex ? ' active' : '');
        btn.textContent = pg.tab;
        btn.onclick = function () {
          if (DF.Audio) DF.Audio.play('uiClick');
          state.pageIndex = idx;
          renderModal();
        };
        tabsEl.appendChild(btn);
      })(i, PAGES[i]);
    }

    if (titleEl) titleEl.textContent = page.title;
    if (subEl) subEl.textContent = page.subtitle;
    visualEl.innerHTML = page.renderVisual ? page.renderVisual() : '';

    var ptsHtml = '';
    for (var p = 0; p < (page.points || []).length; p++) {
      ptsHtml += '<li>' + page.points[p] + '</li>';
    }
    pointsEl.innerHTML = ptsHtml;

    if (counterEl) {
      counterEl.textContent = (state.pageIndex + 1) + ' / ' + PAGES.length;
    }
    if (prevBtn) {
      prevBtn.disabled = state.pageIndex <= 0;
    }
    if (nextBtn) {
      nextBtn.textContent = state.pageIndex >= PAGES.length - 1 ? 'Valmis ✓' : 'Seuraava →';
    }
  }

  function setPage(idx) {
    state.pageIndex = Math.max(0, Math.min(PAGES.length - 1, idx));
    renderModal();
  }

  function stepPage(delta) {
    var next = state.pageIndex + delta;
    if (next < 0) return false;
    if (next >= PAGES.length) return 'done';
    state.pageIndex = next;
    renderModal();
    return true;
  }

  DF.Tutorial = {
    PAGES: PAGES,
    render: renderModal,
    setPage: setPage,
    stepPage: stepPage,
    hasSeen: hasSeenTutorial,
    markSeen: markTutorialSeen
  };
})(window.DF);

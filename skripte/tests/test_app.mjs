import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let ok = 0, nicht = 0; const pruef = (c, t) => { if (c) ok++; else { nicht++; console.log('FEHLER:', t); } };
for (const gesperrt of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  if (gesperrt) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('gesperrt'); } }); });
  const p = await ctx.newPage(); p.setDefaultTimeout(2500);
  const fehler = []; p.on('pageerror', (e) => fehler.push(String(e)));
  await p.goto('http://localhost:8765/werkzeuge/uebungs-app/index.html');
  await p.fill('#spitzname', 'Krümel');
  for (const [id, v] of [['listening', 9], ['reading', 7], ['passive', 3], ['if', 6], ['vocab', 8], ['writing', 15]]) await p.fill('#p-' + id, String(v));
  const v = await p.textContent('#vorschlag');
  pruef(/Krümel, am meisten fehlt dir bei Passive Voice \(3 von 10\)/.test(v), 'Vorschlag Passive: ' + v.slice(0, 90));
  await p.fill('#p-listening', '1');
  const v2 = await p.textContent('#vorschlag');
  pruef(/Listening \(1 von 10\).*nicht üben.*Passive Voice/.test(v2), 'Listening am schwächsten, Vorschlag übbarer Bereich');
  await p.fill('#p-listening', '9');
  // Passive durchspielen: immer die richtige Antwort
  await p.click('#vorschlag .knopf');
  const A = await p.evaluate(() => window.__app.AUFGABEN.passive);
  for (let i = 0; i < A.length; i++) {
    const a = A[i];
    if (a.o) {
      const opts = await p.$$eval('#u-optionen button', (l) => l.map((x) => x.textContent));
      pruef(opts.length === 3 && opts.includes(a.o[0]), 'Optionen ' + i);
      if (i === 0) { const falsch = opts.find((o) => o !== a.o[0]); await p.click(`#u-optionen button:text-is("${falsch}")`); pruef(/Noch nicht/.test(await p.textContent('#u-rueck')), 'zweiter Versuch'); }
      await p.click(`#u-optionen button:text-is("${a.o[0]}")`);
    } else if (i === 6) {
      // Tippaufgabe: Das Feld sagt, was gemeint ist, und der ausgeschriebene Satz zählt auch
      pruef((await p.getAttribute('#u-feld', 'placeholder')) === 'nur die fehlenden Wörter', 'Platzhalter im Tippfeld');
      await p.fill('#u-feld', 'My bike was stolen.'); await p.click('#u-eingabe .knopf');
    } else { await p.fill('#u-feld', a.t[0].toUpperCase() + '.'); await p.click('#u-eingabe .knopf'); }
    pruef(/Richtig/.test(await p.textContent('#u-rueck')), 'Rückmeldung richtig ' + i);
    await p.click('#u-weiter');
  }
  pruef(/ersten Versuch: 9\. Beim zweiten: 1\. Noch offen: 0/.test(await p.textContent('#e-ergebnis')), 'Übersicht am Ende');
  await p.click('#e-weiterlernen');
  const prompt = await p.textContent('#e-text');
  pruef(prompt === 'Ich bin in der 8. Schulstufe und habe bei der Englisch-Schularbeit im Passiv 3 von 10 Punkten erreicht. Erklär mir die Bildung des Passivs in drei Sätzen. Stell mir dann acht Übungssätze, einen nach dem anderen, und verrate die Lösung erst, wenn ich es versucht habe.', 'Weiterlernen-Prompt wie im Türchen');
  // Tippaufgaben: Lösung allein, im ganzen Satz oder mit einem Stück Satz davor und danach; Falsches bleibt falsch
  const tipp = await p.evaluate(() => {
    const A = window.__app.AUFGABEN, g = window.__app.getipptRichtig, pas = A.passive, wenn = A.if, vok = A.vocab;
    return {
      ja: [g(pas[6], 'was stolen'), g(pas[6], 'My bike was stolen.'), g(pas[6], '  my BIKE was stolen '), g(pas[7], 'The classrooms are cleaned every day.'), g(pas[7], 'are cleaned every day'),
        g(wenn[7], 'If we leave now, we will catch the bus.'), g(wenn[7], 'if we leave now we’ll catch the bus'), g(wenn[7], 'will catch'), g(wenn[8], 'If he had more time, he would learn the guitar.'), g(vok[7], 'Station'), g(vok[7], 'train station')],
      nein: [g(pas[6], 'My bike stolen'), g(pas[6], 'My bike was not stolen'), g(pas[6], 'bike'), g(pas[6], 'My bike is stolen'), g(pas[7], 'The classrooms cleaned every day'), g(wenn[7], 'If we leave now, we would catch the bus'),
        g(wenn[8], 'would had'), g(wenn[8], 'If he would have more time, he would learn the guitar'), g(wenn[8], 'more time'), g(vok[7], 'stop'), g(pas[6], '')]
    };
  });
  pruef(tipp.ja.every(Boolean), 'Tippaufgabe: richtige Schreibweisen zählen ' + tipp.ja);
  pruef(tipp.nein.every((x) => !x), 'Tippaufgabe: Falsches bleibt falsch ' + tipp.nein);
  // Die ersetzte Passiv-Aufgabe: keine „falsche“ Antwort ist richtiges Englisch
  pruef(A[3].q === 'The winners ___ next week.' && A[3].o.join('|') === 'will be announced|will announce|are announce', 'Passiv-Aufgabe 4 ersetzt');
  pruef(!JSON.stringify(await p.evaluate(() => window.__app.AUFGABEN)).includes('will open'), 'kein „will open“ mehr');
  // Weiterlernen für Reading und Vocabulary: ganze, richtige Sätze
  for (const [id, soll] of [
    ['reading', 'Ich bin in der 8. Schulstufe und habe bei der Englisch-Schularbeit beim Leseverstehen 2 von 10 Punkten erreicht. Erklär mir in drei Sätzen, wie ich bei einem Lesetext mit Fragen vorgehe. Gib mir dann einen kurzen Text mit acht Fragen, eine nach der anderen, und verrate die Lösung erst, wenn ich es versucht habe.'],
    ['vocab', 'Ich bin in der 8. Schulstufe und habe bei der Englisch-Schularbeit beim Wortschatz zum Thema Reisen und Umwelt 2 von 10 Punkten erreicht. Erklär mir in drei Sätzen, wie ich mir neue Wörter merke. Frag mich dann acht Wörter zum Thema Reisen und Umwelt ab, eines nach dem anderen, und verrate die Lösung erst, wenn ich es versucht habe.'],
    ['if', 'Ich bin in der 8. Schulstufe und habe bei der Englisch-Schularbeit bei den If-Sätzen 2 von 10 Punkten erreicht. Erklär mir den Unterschied zwischen dem ersten und dem zweiten If-Satz in drei Sätzen. Stell mir dann acht Übungssätze, einen nach dem anderen, und verrate die Lösung erst, wenn ich es versucht habe.']
  ]) {
    await p.click('#e-uebersicht');
    const vorher = await p.inputValue('#p-' + id);
    await p.fill('#p-' + id, '2');
    await p.click('#e-uebersicht').catch(() => {});
    await p.evaluate(() => { document.getElementById('s-start').hidden = true; document.getElementById('s-ende').hidden = false; });
    await p.click('#e-weiterlernen');
    const t = await p.textContent('#e-text');
    pruef(t === soll, 'Weiterlernen ' + id + ': ' + t);
    await p.evaluate(() => { document.getElementById('s-start').hidden = false; document.getElementById('s-ende').hidden = true; });
    await p.fill('#p-' + id, vorher);
    await p.evaluate(() => { document.getElementById('s-start').hidden = true; document.getElementById('s-ende').hidden = false; });
  }
  await p.click('#e-uebersicht');
  // Halbe Punkte bleiben stehen und erscheinen mit Komma
  await p.fill('#p-passive', '3.5');
  pruef((await p.inputValue('#p-passive')) === '3.5', 'halbe Punkte bleiben im Feld: ' + await p.inputValue('#p-passive'));
  pruef(/Passive Voice \(3,5 von 10\)/.test(await p.textContent('#vorschlag')), 'halbe Punkte im Vorschlag mit Komma');
  await p.fill('#p-passive', '3');
  // Volle Punktzahl überall: eigene Meldung statt „am meisten fehlt dir“
  const stand = {};
  for (const [id, max] of [['listening', 10], ['reading', 10], ['passive', 10], ['if', 10], ['vocab', 10], ['writing', 20]]) { stand[id] = await p.inputValue('#p-' + id); await p.fill('#p-' + id, String(max)); }
  const vv = await p.textContent('#vorschlag');
  pruef(/Überall volle Punkte\. Such dir einen Bereich zum Wiederholen aus\./.test(vv) && !/am meisten fehlt/.test(vv), 'Meldung bei voller Punktzahl: ' + vv.slice(0, 80));
  pruef((await p.$$eval('#vorschlag .bereiche button', (l) => l.length)) === 4 && (await p.$$eval('.spur.schwach', (l) => l.length)) === 0, 'volle Punkte: vier Bereiche zur Wahl, kein roter Balken');
  for (const id of Object.keys(stand)) await p.fill('#p-' + id, stand[id]);
  pruef((await p.getAttribute('#spitzname', 'placeholder')) === 'zum Beispiel Bücherwurm', 'Platzhalter ohne Keks');
  pruef((await p.evaluate(() => window.__app.AUFGABEN.vocab[5].e)) === 'Ein „youth hostel“ ist eine Jugendherberge.', 'Artikel bei „youth hostel“');
  // Neu laden: Spitzname und Punkte bleiben (nur wenn Speicher frei)
  await p.reload();
  const name = await p.inputValue('#spitzname'), pk = await p.inputValue('#p-passive');
  if (gesperrt) pruef(name === '' && pk === '', 'gesperrt: nichts gespeichert, App läuft');
  else pruef(name === 'Krümel' && pk === '3', 'Spitzname und Punkte bleiben im Browser');
  // Alle Bereiche: Antworten eindeutig, keine doppelten Optionen
  const alle = await p.evaluate(() => window.__app.AUFGABEN);
  for (const [k, l] of Object.entries(alle)) { pruef(l.length === 10, k + ': 10 Aufgaben'); l.forEach((a, i) => pruef((a.o && new Set(a.o).size === 3) || (a.t && a.t.length), k + ' ' + i)); }
  pruef(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'kein seitliches Scrollen');
  pruef(fehler.length === 0, 'keine Fehler ' + fehler);
  await ctx.close();
}
// Baukasten
{
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const fehler = []; p.on('pageerror', (e) => fehler.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') fehler.push(m.text()); });
  await p.goto('http://localhost:8765/werkzeuge/prompt-baukasten/index.html');
  const prompt = () => p.textContent('#prompt');
  const t = await prompt();
  // Erste Zeile, Versuche und Regeln laut ENTSCHEIDUNGEN.md (vorher: „… mit integriertem CSS und JavaScript.“, ohne Versuche, ohne „nachladen“)
  pruef(t.startsWith('Bau ein Lernspiel als eine einzige HTML-Datei.\n\nRahmen: Französisch, 1. Lernjahr, Thema En ville. Gespielt wird am Handy, eine Runde dauert etwa 2 Minuten;'), 'Baukasten Anfang');
  pruef(t.includes('Ablauf: 8 Aufgaben in zufälliger Reihenfolge. Rückmeldung sofort nach jeder Aufgabe. Pro Aufgabe zwei Versuche; die Lösung erscheint erst danach. Am Schluss eine Übersicht: richtig beim ersten Versuch, richtig beim zweiten, noch offen.'), 'Ablauf mit zwei Versuchen');
  pruef(t.includes('Regeln: keine Namen abfragen, nichts speichern, verschicken oder nachladen, große Schrift, mit Tastatur und Touch bedienbar.'), 'Regeln mit „nachladen“');
  pruef(t.includes('Spielform: Paare zuordnen. Links stehen Begriffe'), 'Spielform mit Ablauf');
  pruef(/la gare – der Bahnhof/.test(t) && /Stell mir zuerst bis zu drei Rückfragen/.test(t), 'Inhalte und Rückfragen');
  pruef(t.includes('l\'école (f.) – die Schule'), 'Französisch-Beispiel: l\'école (f.)');
  pruef(t.includes('Inhalte: Verwende ausschließlich diese Inhalte und erfinde keine dazu:\nla gare'), 'Inhaltszeile bei Paare zuordnen unverändert');
  await p.check('#schwer');
  pruef(/in der Reihenfolge meiner Liste; die leichten Aufgaben stehen oben/.test(await prompt()), 'Option steigende Schwierigkeit');
  // Memory: keine Zeile zu den zwei Versuchen
  await p.selectOption('#form-wahl', 'memory');
  pruef(!/zwei Versuche/.test(await prompt()) && /Spielform: Memory\./.test(await prompt()), 'Memory ohne Versuchszeile');
  await p.selectOption('#form-wahl', 'zuordnen');
  // Rechentrainer mit „Steigende Schwierigkeit“ (Haken ist noch gesetzt): keine „Liste“, die es nicht gibt
  await p.click('#beispiele button:text-is("Mathematik")');
  let m = await prompt();
  pruef(/Rechentrainer.*erzeugt die Aufgaben selbst/s.test(m), 'Rechentrainer');
  pruef(m.includes('Ablauf: 10 Aufgaben mit steigender Schwierigkeit. Rückmeldung') && !/meiner Liste/.test(m), 'Rechentrainer + steigend ohne „meiner Liste“');
  pruef(m.includes('Inhalte: Das Spiel erzeugt die Aufgaben selbst nach Zufall. Zeig mir zuerst fünf Beispielaufgaben mit Rechenweg, bevor du baust. Ich prüfe sie.'), 'Rechentrainer ohne Vorgaben');
  await p.fill('#inhalt', 'Zähler und Nenner bis 60\nnur kürzen');
  m = await prompt();
  pruef(m.includes('nach diesen Vorgaben:\nZähler und Nenner bis 60\nnur kürzen\nZeig mir zuerst fünf Beispielaufgaben') && !/kürzen Zeig/.test(m), 'Rechentrainer mit Vorgaben: neuer Satz in neuer Zeile');
  pruef(!/meiner Liste/.test(m), 'Rechentrainer mit Vorgaben + steigend ohne „meiner Liste“');
  // Leeres Feld + steigend bei einer anderen Spielform
  await p.fill('#inhalt', ''); await p.selectOption('#form-wahl', 'quiz');
  m = await prompt();
  pruef(m.includes('Aufgaben mit steigender Schwierigkeit.') && m.includes('Inhalte: Schlag mir 10 Aufgaben vor') && !/meiner Liste/.test(m), 'leeres Feld + steigend widerspruchsfrei');
  await p.uncheck('#schwer');
  // Anzahl und Minuten begrenzt
  await p.fill('#anzahl', '0'); await p.fill('#minuten', '-3');
  m = await prompt();
  pruef(m.includes('Ablauf: 1 Aufgabe in zufälliger') && m.includes('dauert etwa 1 Minute;') && m.includes('Schlag mir eine Aufgabe vor, die zu Schulstufe und Thema passt, und zeig sie mir, bevor du baust.'), 'Anzahl 0 und Minuten −3 werden zu 1, in der Einzahl');
  await p.fill('#anzahl', '500'); await p.fill('#minuten', '90');
  m = await prompt();
  pruef(m.includes('Ablauf: 100 Aufgaben') && m.includes('dauert etwa 45 Minuten'), 'Anzahl 500 und Minuten 90 werden zu 100 und 45');
  await p.fill('#anzahl', ''); await p.fill('#minuten', '');
  m = await prompt();
  pruef(m.includes('Ablauf: 10 Aufgaben') && m.includes('dauert etwa 5 Minuten'), 'leere Zahlenfelder: 10 und 5');
  await p.fill('#anzahl', '250'); await p.press('#anzahl', 'Tab');
  pruef((await p.inputValue('#anzahl')) === '100', 'Feld zeigt nach dem Verlassen den begrenzten Wert');
  await p.fill('#anzahl', '10'); await p.fill('#minuten', '5');
  // Quiz und „Stimmt oder stimmt nicht“: Inhaltszeile ohne Widerspruch
  await p.fill('#inhalt', 'Wie heißt die Hauptstadt von Portugal? – Lissabon');
  m = await prompt();
  pruef(m.includes('Inhalte: Verwende ausschließlich diese Fragen und Lösungen. Falsche Antworten und Erklärungen, die in meiner Liste fehlen, ergänzt du und zeigst sie mir, bevor du baust:\nWie heißt') && !/erfinde keine dazu/.test(m), 'Quiz: Inhaltszeile');
  pruef(/Pro Zeile eine Frage mit der richtigen Antwort\./.test(await p.textContent('#inhalt-hinweis')), 'Quiz: Hinweis unter dem Feld');
  await p.selectOption('#form-wahl', 'wahr');
  m = await prompt();
  pruef(m.includes('Inhalte: Verwende ausschließlich diese Aussagen und Lösungen. Erklärungen, die in meiner Liste fehlen, ergänzt du und zeigst sie mir, bevor du baust:\n') && !/erfinde keine dazu/.test(m), 'Stimmt oder stimmt nicht: Inhaltszeile');
  // Beispiel antippen überschreibt eigene Inhalte nicht
  await p.click('#beispiele button:text-is("Englisch")');
  pruef((await p.inputValue('#inhalt')) === 'Wie heißt die Hauptstadt von Portugal? – Lissabon' && (await p.inputValue('#fach')) === 'Englisch', 'eigene Inhalte bleiben beim Tipp auf ein Beispiel');
  await p.fill('#inhalt', '');
  await p.click('#beispiele button:text-is("Französisch")');
  pruef((await p.inputValue('#inhalt')).startsWith('la gare'), 'leeres Feld: Beispiel-Inhalt kommt');
  await p.click('#beispiele button:text-is("Englisch")');
  pruef((await p.inputValue('#inhalt')) === '', 'Beispiel-Inhalt wird beim nächsten Beispiel ersetzt');
  await p.click('#beispiele button:text-is("Geschichte")');
  m = await prompt();
  pruef(m.includes('Thema Französische Revolution: Ereignisse 1789 bis 1799.') && m.includes('Spielform: In die richtige Reihenfolge bringen.'), 'Beispiel Geschichte mit echtem Thema');
  await p.fill('#stufe', '');
  pruef((await prompt()).includes('[Schulstufe/Klasse]'), 'Platzhalter [Schulstufe/Klasse] bei leerem Feld');
  const klein = await p.$$eval('button, input:not([type=radio]):not([type=checkbox]), select, textarea, .wahl label, label.check', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.textContent.slice(0, 20)) + ' ' + Math.round(e.getBoundingClientRect().height)));
  pruef(klein.length === 0, 'Baukasten: Zielgrößen ab 44 px ' + klein.join(', '));
  pruef(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'Baukasten ohne seitliches Scrollen');
  pruef(fehler.length === 0, 'Baukasten: keine Fehler ' + fehler);
}
console.log(`Bestanden: ${ok}, nicht bestanden: ${nicht}`);
await b.close();

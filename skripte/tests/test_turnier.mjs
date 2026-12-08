// Spielt das Turnier mit 30 Fragen viele Male durch und prüft die Regeln.
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(2500);
const fehler = []; p.on('pageerror', (e) => fehler.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') fehler.push(m.text()); });
// „Zurück zur Eingabe“ und „Neues Turnier“ fragen jetzt nach; im Durchlauf bestätigt der Test die Rückfrage
p.on('dialog', (d) => d.accept());
await p.goto('http://localhost:8765/werkzeuge/quizturnier/index.html');
let ok = 0, nicht = 0; const pruef = (bed, txt) => { if (bed) ok++; else { nicht++; console.log('FEHLER:', txt); } };
const tab = ['Frage\tA\tB\tC\trichtig\tLernziel', ...Array.from({ length: 30 }, (_, i) => `Frage ${i + 1}?\tAntwort a${i + 1}\tAntwort b${i + 1}\tAntwort c${i + 1}\t${'ABC'[i % 3]}\tZiel ${i + 1}`)].join('\n');
const md = ['| Frage | A | B | C | richtig | Lernziel |', '|---|---|---|---|---|---|', ...Array.from({ length: 30 }, (_, i) => `| **Frage ${i + 1}?** | a | b | c | ${'ABC'[i % 3]} | Z |`)].join('\n');
// Einlesen
for (const [art, text] of [['Tabulator', tab], ['Markdown', md]]) {
  const r = await p.evaluate((t) => window.__turnier.liesFragen(t), text);
  pruef(r.fragen.length === 30 && r.fehler.length === 0, `${art}: 30 Fragen, keine Fehler (${r.fragen.length}, ${r.fehler})`);
  pruef(r.fragen[0].f === 'Frage 1?' && r.fragen[1].r === 1 && r.fragen[0].a.length === 3, `${art}: Spalten richtig`);
}
const kaputt = await p.evaluate(() => window.__turnier.liesFragen('Frage\tA\tB\tC\trichtig\nX?\t1\t2\t3\tD\nY?\t1\t2\t3\tB'));
pruef(kaputt.fragen.length === 1 && kaputt.fehler.length === 1, 'falsche Lösung „D“ wird gemeldet');
// Statusmeldung
await p.fill('#fragen', tab);
const status = await p.textContent('#status');
pruef(/30 Fragen erkannt/.test(status) && /7 Duelle/.test(status) && !/knapp/.test(status), 'Status bei 8 Teams und 30 Fragen: ' + status);
await p.fill('#fragen', tab.split('\n').slice(0, 11).join('\n'));
pruef(/knapp/.test(await p.textContent('#status')), 'Warnung bei 10 Fragen');

async function turnier(teams, wahl, fragenText = tab) {
  await p.evaluate(() => { const S = window.__turnier.zustand(); if (S) document.getElementById('abbruch').click(); });
  await p.evaluate(() => { document.querySelectorAll('section').forEach((s) => (s.hidden = s.id !== 's-start')); });
  await p.fill('#teams', teams.join('\n'));
  await p.fill('#fragen', fragenText);
  await p.click('#los');
  const gesehen = new Set(); let schritte = 0, ausgegangen = 0;
  while (schritte++ < 400) {
    if (await p.isVisible('#s-ende')) break;
    if (await p.isVisible('#s-baum')) { await p.click('#weiter-duell'); continue; }
    if (await p.isVisible('#aus')) { ausgegangen++; await p.click(Math.random() < 0.5 ? '#aus-a' : '#aus-b'); continue; }
    if (await p.isVisible('#naechste')) { await p.click('#naechste'); continue; }
    const S = await p.evaluate(() => window.__turnier.zustand());
    if (await p.isVisible('#aufloesen')) {
      pruef(!gesehen.has(S.frage), 'Frage doppelt: ' + S.frage); gesehen.add(S.frage);
      await p.click('#aufloesen'); continue;
    }
    await p.click('#w-' + wahl());
  }
  const S = await p.evaluate(() => window.__turnier.zustand());
  return { S, ausgegangen, gesehen };
}
// 1) Acht Teams, zufällige Wertungen, mehrere Durchläufe
for (let i = 0; i < 6; i++) {
  const { S } = await turnier(Array.from({ length: 8 }, (_, k) => 'Team ' + (k + 1)), () => ['a', 'b', 'beide', 'keins'][Math.floor(Math.random() * 4)]);
  const sieger = S.runden[S.runden.length - 1][0].sieger;
  pruef(await p.isVisible('#s-ende') && sieger !== null, 'Turnier endet mit Sieger');
  pruef(S.runden.length === 3 && S.runden[0].every((m) => !m.frei), '8 Teams: drei Runden, keine Freilose');
  const duelle = S.runden.flat().filter((m) => !m.frei).length;
  pruef(duelle === 7, '7 Duelle');
  const liste = await p.$$eval('#falsch li', (l) => l.length);
  pruef(liste === S.beideFalsch.length, 'Liste „beide falsch“ vollständig');
}
// 2) Sechs Teams: Freilose
{
  const { S } = await turnier(['A', 'B', 'C', 'D', 'E', 'F'], () => (Math.random() < 0.5 ? 'a' : 'b'));
  const frei = S.runden[0].filter((m) => m.frei);
  pruef(frei.length === 2 && frei.every((m) => m.sieger === m.a), '6 Teams: zwei Freilose, Team kommt weiter');
  pruef(S.runden[1].every((m) => !(S.runden[0][0].frei && S.runden[0][1].frei)), 'Freilose nicht im selben Ast');
  pruef(await p.isVisible('#s-ende'), '6 Teams: Turnier endet');
}
// 3) Fragen gehen aus (nur 5 Fragen, immer „beide falsch“)
{
  const wenig = tab.split('\n').slice(0, 6).join('\n');
  const { S, ausgegangen } = await turnier(Array.from({ length: 8 }, (_, k) => 'T' + k), () => 'keins', wenig);
  pruef(ausgegangen >= 1, 'Meldung, wenn die Fragen aus sind');
  pruef(await p.isVisible('#s-ende'), 'Turnier endet auch ohne Fragen');
  pruef(S.beideFalsch.length === 5, 'alle 5 Fragen in der Liste „beide falsch“');
}
// 4) Zurücknehmen
{
  await p.click('#abbruch').catch(() => {});
  await p.evaluate(() => { document.querySelectorAll('section').forEach((s) => (s.hidden = s.id !== 's-start')); });
  await p.fill('#teams', 'Rot\nBlau'); await p.fill('#fragen', tab); await p.click('#los');
  await p.click('#weiter-duell'); await p.click('#aufloesen');
  const vorher = await p.evaluate(() => JSON.stringify(window.__turnier.zustand().runden));
  await p.click('#w-a');
  pruef(await p.isVisible('#naechste'), '1 Punkt reicht zum Sieg');
  await p.click('#zurueck-duell');
  const nachher = await p.evaluate(() => JSON.stringify(window.__turnier.zustand().runden));
  pruef(vorher === nachher, 'Zurücknehmen stellt den Stand wieder her');
  pruef(await p.isVisible('#wertung'), 'nach dem Zurücknehmen wieder bei der Wertung');
  const erwartet = await p.evaluate(() => { const S = window.__turnier.zustand(); return S.teams[S.runden[0][0].b]; });
  await p.click('#w-b'); await p.click('#naechste');
  pruef(await p.isVisible('#s-ende') && (await p.textContent('#sieger')) === erwartet, 'Sieger nach geänderter Wertung');
  await p.click('#zurueck-ende');
  pruef(await p.isVisible('#s-duell'), 'Zurücknehmen auch vom Ende aus');
}
// 5) Zwei Punkte zum Weiterkommen
{
  await p.click('#zum-baum'); await p.click('#abbruch');
  await p.fill('#teams', 'Rot\nBlau'); await p.selectOption('#punkte', '2'); await p.fill('#fragen', tab); await p.click('#los');
  await p.click('#weiter-duell'); await p.click('#aufloesen'); await p.click('#w-a');
  pruef(await p.isVisible('#aufloesen') && !(await p.isVisible('#naechste')), 'mit 2 Punkten reicht einer nicht');
  await p.click('#aufloesen'); await p.click('#w-a');
  pruef(await p.isVisible('#naechste'), 'zweiter Punkt entscheidet');
  await p.selectOption('#punkte', '1').catch(() => {});
}
// 6) Handybreite ohne seitliches Scrollen
await p.setViewportSize({ width: 390, height: 844 });
await p.click('#naechste'); await p.click('#baum-ende');
const quer = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
pruef(!quer, 'kein seitliches Scrollen am Handy');
// 7) Nichts gespeichert, nichts nachgeladen
const speicher = await p.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch (e) { return 0; } });
pruef(speicher === 0, 'nichts im Browser gespeichert');
pruef(fehler.length === 0, 'keine Fehler in der Konsole: ' + fehler.join(' | '));

// ---------- Neue Fälle (Qualitätscheck 8.12.) ----------
{
  const q = await b.newPage({ viewport: { width: 1280, height: 720 } }); q.setDefaultTimeout(2500);
  const f2 = []; q.on('pageerror', (e) => f2.push(String(e))); q.on('console', (m) => { if (m.type() === 'error') f2.push(m.text()); });
  const dialoge = []; let annehmen = true;
  q.on('dialog', (d) => { dialoge.push({ art: d.type(), text: d.message() }); return annehmen ? d.accept() : d.dismiss(); });
  await q.goto('http://localhost:8765/werkzeuge/quizturnier/index.html');
  const lies = (t) => q.evaluate((x) => window.__turnier.liesFragen(x), t);
  const zeilen30 = (vorn) => Array.from({ length: 30 }, (_, i) => vorn(i) + `Frage ${i + 1}? | a${i + 1} | b${i + 1} | c${i + 1} | ${'ABC'[i % 3]} |`);
  // 8) Kopfzeile mit Nummernspalte davor (Striche und Tabulatoren)
  let r = await lies(['| Nr. | Frage | A | B | C | richtig |', '|---|---|---|---|---|---|', ...zeilen30((i) => `| ${i + 1} | `)].join('\n'));
  pruef(r.fragen.length === 30 && r.fehler.length === 0, `Nummernspalte (Striche): 30 Fragen, keine Fehler (${r.fragen.length}, ${r.fehler})`);
  pruef(r.fragen[0].f === 'Frage 1?' && r.fragen[0].a.join() === 'a1,b1,c1' && r.fragen[1].r === 1, 'Nummernspalte: Frage, Antworten und Lösung in den richtigen Spalten');
  r = await lies(['Nr\tFrage\tA\tB\tC\tRichtig\tLernziel', ...Array.from({ length: 30 }, (_, i) => `${i + 1}.\tFrage ${i + 1}?\ta\tb\tc\t${'ABC'[i % 3]}\tZ`)].join('\n'));
  pruef(r.fragen.length === 30 && r.fehler.length === 0 && r.fragen[2].f === 'Frage 3?' && r.fragen[2].r === 2, `Nummernspalte (Tabulator, Zusatzspalte): ${r.fragen.length}, ${r.fehler}`);
  // Kopfzeile ohne das Wort „Frage“: an A, B, C erkannt
  r = await lies(['| # | Text | A | B | C | Lösung |', '|---|---|---|---|---|---|', ...zeilen30((i) => `| ${i + 1} | `)].join('\n'));
  pruef(r.fragen.length === 30 && r.fehler.length === 0 && r.fragen[0].f === 'Frage 1?', `Kopfzeile „# | Text | A | B | C | Lösung“: ${r.fragen.length}, ${r.fehler}`);
  // Nummernspalte ganz ohne Kopfzeile
  r = await lies(zeilen30((i) => `| ${i + 1} | `).join('\n'));
  pruef(r.fragen.length === 30 && r.fehler.length === 0 && r.fragen[29].f === 'Frage 30?', `Nummernspalte ohne Kopfzeile: ${r.fragen.length}, ${r.fehler}`);
  // Keine Zeile verschwindet still: erste Zeile ohne Kopf mit Tippfehler in der Lösung wird gemeldet
  r = await lies('X?\t1\t2\t3\tD\nY?\t1\t2\t3\tB');
  pruef(r.fragen.length === 1 && r.fehler.length === 1 && /^Zeile 1: richtige Antwort/.test(r.fehler[0]), 'erste Zeile mit Lösung „D“ wird gemeldet: ' + r.fehler);
  r = await lies('X?\t1\t2\nY?\t1\t2\t3\tB');
  pruef(r.fragen.length === 1 && /^Zeile 1: weniger als fünf Spalten/.test(r.fehler[0] || ''), 'erste Zeile mit zu wenig Spalten wird gemeldet: ' + r.fehler);
  // Ohne Kopfzeile bleibt die erste Frage erhalten, auch wenn ihre Antworten a, b, c heißen
  r = await lies('| Welcher Buchstabe kommt zuerst? | a | b | c | A |\n| Und welcher zuletzt? | a | b | c | C |');
  pruef(r.fragen.length === 2 && r.fehler.length === 0, 'ohne Kopfzeile: beide Fragen gelesen ' + r.fragen.length);
  r = await lies('| Frage | A | B | C | richtig |\n| --- | --- | --- | --- | --- |\n| Eins? | x | y | z | B |');
  pruef(r.fragen.length === 1 && r.fehler.length === 0 && r.fragen[0].f === 'Eins?', 'gewohnte Kopfzeile weiter übersprungen');

  // 9) Beschriftungen: Bedienhinweis sichtbar statt Platzhalter, Meldung in du-Form
  pruef((await q.getAttribute('#fragen', 'placeholder')) === null, 'Fragenfeld ohne Platzhalter');
  const hilfe = await q.$eval('#fragen-hilfe', (e) => ({ t: e.textContent, sichtbar: e.offsetParent !== null, ganz: e.scrollWidth <= e.clientWidth + 1 }));
  pruef(hilfe.sichtbar && hilfe.ganz && /senkrechten Strichen aus dem Chat ein\.$/.test(hilfe.t), 'Bedienhinweis vollständig sichtbar: ' + hilfe.t);
  await q.fill('#teams', 'Nur eins');
  pruef(/Trag mindestens zwei Teams ein\./.test(await q.textContent('#status')) && await q.isDisabled('#los'), 'Meldung bei einem Team');

  // 10) Rückfrage vor „Zurück zur Eingabe“, vor „Neues Turnier“ und vor dem Neuladen; Felder überleben das Neuladen
  await q.fill('#teams', 'Rot\nBlau\nGelb\nGrün'); await q.click('#beispiel');
  const fragenText = await q.inputValue('#fragen');
  // Neuladen mit F5 wie im Unterricht: Nur dann stellt der Browser die Felder wieder her (page.reload() tut das nicht)
  const neuladen = async () => { await q.keyboard.press('F5'); await q.waitForTimeout(1200); };
  await neuladen();
  pruef(dialoge.length === 0, 'ohne laufendes Turnier keine Rückfrage beim Neuladen');
  pruef((await q.inputValue('#fragen')) === fragenText && (await q.inputValue('#teams')) === 'Rot\nBlau\nGelb\nGrün', 'Teams und Fragen stehen nach dem Neuladen wieder da');
  pruef(/3 Fragen erkannt/.test(await q.textContent('#status')) && !(await q.isDisabled('#los')), 'Status nach dem Neuladen neu gerechnet: ' + await q.textContent('#status'));
  await q.click('#los');
  annehmen = false; await q.click('#abbruch');
  pruef(dialoge.length === 1 && dialoge[0].art === 'confirm' && dialoge[0].text === 'Turnier beenden? Der Turnierbaum geht verloren.', 'Rückfrage bei „Zurück zur Eingabe“: ' + JSON.stringify(dialoge));
  pruef(await q.isVisible('#s-baum') && (await q.evaluate(() => window.__turnier.zustand())) !== null, 'abgelehnt: Turnier läuft weiter');
  await q.click('#weiter-duell'); await q.click('#aufloesen'); await q.click('#w-a');
  // Die Rückfrage des Browsers meldet Playwright nur bei page.reload(); abgelehnt bleibt die Seite stehen
  await q.reload({ timeout: 3000 }).catch(() => {});
  pruef(dialoge.length === 2 && dialoge[1].art === 'beforeunload', 'Rückfrage vor dem Neuladen im laufenden Turnier: ' + JSON.stringify(dialoge.slice(1)));
  pruef(await q.isVisible('#s-duell') && (await q.evaluate(() => window.__turnier.zustand().runden[0].some((m) => m.pa + m.pb > 0 || m.sieger !== null))), 'abgelehnt: Stand bleibt');
  annehmen = true;
  // 11) „Die Fragen sind aus“ ohne zweite Meldung (drei Beispielfragen, drei Runden ohne Entscheidung)
  await q.click('#naechste'); await q.click('#weiter-duell');
  await q.click('#aufloesen'); await q.click('#w-beide');
  pruef((await q.textContent('#ergebnis')) === 'Beide richtig: nächste Frage.', 'Meldung, solange Fragen da sind');
  await q.click('#aufloesen'); await q.click('#w-keins');
  pruef(await q.isVisible('#aus') && await q.isHidden('#ergebnis'), '„Die Fragen sind aus“ steht allein: ' + await q.textContent('#ergebnis'));
  pruef(/Die Fragen sind aus\. Wer kommt weiter\?/.test(await q.textContent('#aus')), 'Text der Meldung');
  await q.click('#aus-a'); await q.click('#naechste'); await q.click('#weiter-duell'); await q.click('#aus-b'); await q.click('#naechste');
  pruef(await q.isVisible('#s-ende'), 'Turnier endet');
  await q.click('#neu');
  pruef(dialoge.length === 3 && dialoge[2].art === 'confirm' && await q.isVisible('#s-start'), 'Rückfrage bei „Neues Turnier“, bestätigt: Eingabe');
  pruef((await q.inputValue('#fragen')) === fragenText, 'Fragen stehen nach dem Turnier noch im Feld');
  await neuladen();
  pruef(dialoge.length === 3 && (await q.inputValue('#fragen')) === fragenText, 'nach dem Turnier keine Rückfrage mehr beim Neuladen, Fragen bleiben');

  // 12) Punktezeile in richtigem Deutsch
  await q.fill('#teams', 'Rot\nBlau'); await q.selectOption('#punkte', '3'); await q.click('#beispiel'); await q.click('#los'); await q.click('#weiter-duell');
  let pkt = await q.$$eval('.team .pkt', (l) => l.map((x) => x.textContent));
  pruef(pkt.join('|') === '0 von 3 Punkten|0 von 3 Punkten', 'Punktezeile bei 3 Punkten: ' + pkt);
  await q.click('#aufloesen'); await q.click('#w-a');
  pkt = await q.$$eval('.team .pkt', (l) => l.map((x) => x.textContent));
  pruef(pkt.join('|') === '1 von 3 Punkten|0 von 3 Punkten', 'Punktezeile nach einem Punkt: ' + pkt);
  await q.click('#zum-baum'); await q.click('#abbruch'); await q.selectOption('#punkte', '1'); await q.click('#los'); await q.click('#weiter-duell');
  pkt = await q.$$eval('.team .pkt', (l) => l.map((x) => x.textContent));
  pruef(pkt.join('|') === '0 Punkte|0 Punkte', 'Punktezeile bei einem Punkt: ' + pkt);
  await q.click('#aufloesen'); await q.click('#w-b');
  pkt = await q.$$eval('.team .pkt', (l) => l.map((x) => x.textContent));
  pruef(pkt.join('|') === '0 Punkte|1 Punkt', 'Punktezeile Einzahl: ' + pkt);
  await q.click('#naechste'); await q.click('#neu');

  // 13) Beamer 1920×1080: Baum, Frage, Antworten und Lückenliste groß genug; A/B/C in der Textschrift
  await q.setViewportSize({ width: 1920, height: 1080 });
  const tab30 = ['Frage\tA\tB\tC\trichtig', ...Array.from({ length: 30 }, (_, i) => `Welche Antwort stimmt bei Frage ${i + 1}?\tAntwort a${i + 1}\tAntwort b${i + 1}\tAntwort c${i + 1}\t${'ABC'[i % 3]}`)].join('\n');
  await q.fill('#teams', Array.from({ length: 8 }, (_, k) => 'Team ' + (k + 1)).join('\n')); await q.fill('#fragen', tab30); await q.click('#los');
  const px = (sel) => q.$eval(sel, (e) => parseFloat(getComputedStyle(e).fontSize));
  pruef((await px('.spiel div')) >= 28 && (await px('.runde h2')) >= 24, 'Beamer: Turnierbaum ' + await px('.spiel div') + ' px, Rundentitel ' + await px('.runde h2') + ' px');
  pruef(await q.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.getElementById('baum').scrollWidth <= document.getElementById('baum').clientWidth + 1), 'Beamer: Baum mit 8 Teams ohne Scrollen');
  await q.click('#weiter-duell');
  pruef((await px('#frage')) >= 60 && (await px('.antwort')) >= 40, 'Beamer: Frage ' + await px('#frage') + ' px, Antworten ' + await px('.antwort') + ' px');
  const schrift = await q.$eval('.antwort b', (e) => getComputedStyle(e).fontFamily);
  pruef(/^"?Figtree/.test(schrift), 'Antwortbuchstaben in der Textschrift: ' + schrift);
  await q.click('#aufloesen'); await q.click('#w-keins');
  for (let i = 0; i < 200 && !(await q.isVisible('#s-ende')); i++) {
    if (await q.isVisible('#s-baum')) await q.click('#weiter-duell');
    else if (await q.isVisible('#naechste')) await q.click('#naechste');
    else if (await q.isVisible('#aufloesen')) await q.click('#aufloesen');
    else if (await q.isVisible('#aus')) await q.click('#aus-a');
    else await q.click('#w-a');
  }
  pruef((await q.$$eval('#falsch li', (l) => l.length)) === 1 && (await px('#falsch')) >= 28, 'Beamer: Lückenliste ' + await px('#falsch') + ' px');
  const sp = await q.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch (e) { return 0; } });
  pruef(sp === 0, 'weiterhin nichts im Browser gespeichert');
  pruef(f2.length === 0, 'neue Fälle: keine Fehler in der Konsole: ' + f2.join(' | '));
  await q.close({ runBeforeUnload: false });
}
console.log(`Bestanden: ${ok}, nicht bestanden: ${nicht}`);
await b.close();

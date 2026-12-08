// Test für werkzeuge/gruppen-timer. Erwartet einen Server auf localhost:8765 mit _site/ als Wurzel.
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let ok = 0, nicht = 0; const pruef = (c, t) => { if (c) ok++; else { nicht++; console.log('FEHLER:', t); } };
const ADRESSE = 'http://localhost:8765/werkzeuge/gruppen-timer/index.html';
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage(); p.setDefaultTimeout(2500);
const fehler = [], fremd = [];
p.on('pageerror', (e) => fehler.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') fehler.push(m.text()); });
p.on('request', (r) => { if (!r.url().startsWith('http://localhost:8765/')) fremd.push(r.url()); });
await p.goto(ADRESSE);

const namenListe = (n) => Array.from({ length: n }, (_, i) => 'Kind ' + (i + 1));
async function lose(namen, groesse) {
  if (await p.isVisible('#aendern')) await p.click('#aendern');
  await p.fill('#namen', Array.isArray(namen) ? namen.join('\n') : namen);
  await p.selectOption('#groesse', String(groesse));
  await p.click('#losen');
  return p.$$eval('.karte', (l) => l.map((k) => [...k.querySelectorAll('li')].map((li) => li.textContent)));
}

// 1) Gruppengrößen: die Fälle aus dem Auftrag und weitere
for (const [n, g, soll] of [
  [25, 4, [5, 4, 4, 4, 4, 4]], [22, 6, [6, 6, 5, 5]], [7, 4, [4, 3]], [11, 4, [4, 4, 3]], [23, 6, [6, 6, 6, 5]],
  [24, 4, [4, 4, 4, 4, 4, 4]], [9, 4, [5, 4]], [10, 3, [4, 3, 3]], [5, 2, [3, 2]], [26, 5, [6, 5, 5, 5, 5]], [3, 4, [3]], [2, 6, [2]]
]) {
  const gr = await lose(namenListe(n), g);
  pruef(gr.map((x) => x.length).join() === soll.join(), `${n} Namen bei Größe ${g}: ${gr.map((x) => x.length)} statt ${soll}`);
  const alle = gr.flat().sort();
  pruef(alle.length === n && new Set(alle).size === n, `${n} bei ${g}: jeder Name genau einmal`);
}
// Alle Kombinationen: Abweichung höchstens eine Person, wo das rechnerisch geht; nie schlechter als die beste Aufteilung
const rechnung = await p.evaluate(() => {
  const schlecht = [], ueberEins = [];
  for (let g = 2; g <= 6; g++) for (let n = g; n <= 60; n++) {
    const abw = (k) => Math.max(Math.abs(Math.ceil(n / k) - g), Math.abs(Math.floor(n / k) - g));
    let beste = Infinity; for (let k = 1; k <= n; k++) beste = Math.min(beste, abw(k));
    const k = window.__gruppen.gruppenzahl(n, g);
    if (abw(k) !== beste) schlecht.push(n + '/' + g);
    if (abw(k) > 1) ueberEins.push(n + '/' + g);
  }
  return { schlecht, ueberEins };
});
pruef(rechnung.schlecht.length === 0, 'Gruppenzahl nie schlechter als möglich: ' + rechnung.schlecht);
// Mehr als eine Person Abweichung bleibt nur, wo es keine bessere Aufteilung gibt (7 bei 5; 8 und 9 bei 6)
pruef(rechnung.ueberEins.join() === '7/5,8/6,9/6', 'Abweichung über eine Person nur in den unvermeidbaren Fällen: ' + rechnung.ueberEins);
// „Neu mischen“ behält die Aufteilung und mischt neu
{
  const eins = await lose(namenListe(25), 4);
  let anders = false;
  for (let i = 0; i < 5 && !anders; i++) { await p.click('#nochmal'); const zwei = await p.$$eval('.karte', (l) => l.map((k) => [...k.querySelectorAll('li')].map((li) => li.textContent))); anders = JSON.stringify(eins) !== JSON.stringify(zwei); pruef(zwei.map((x) => x.length).join() === '5,4,4,4,4,4', 'Neu mischen: Größen bleiben'); }
  pruef(anders, 'Neu mischen ergibt eine andere Verteilung');
}

// 2) Einzeilige Listen werden getrennt, „Müller, Anna“ pro Zeile bleibt ein Name
await p.click('#aendern');
for (const [text, soll, was] of [
  ['Anna, Ben, Clara, Deniz', ['Anna', 'Ben', 'Clara', 'Deniz'], 'Kommas'],
  ['Anna; Ben;Clara ; Deniz;', ['Anna', 'Ben', 'Clara', 'Deniz'], 'Strichpunkte'],
  ['Anna\tBen\tClara\tDeniz', ['Anna', 'Ben', 'Clara', 'Deniz'], 'Tabulatoren (Excel-Zeile)'],
  ['Müller, Anna; Huber, Ben; Kaya, Deniz', ['Müller, Anna', 'Huber, Ben', 'Kaya, Deniz'], 'Strichpunkte vor Kommas'],
  ['Müller, Anna\nHuber, Ben\nKaya, Deniz', ['Müller, Anna', 'Huber, Ben', 'Kaya, Deniz'], '„Nachname, Vorname“ pro Zeile'],
  ['Anna\r\n\r\n  Ben  \r\nClara', ['Anna', 'Ben', 'Clara'], 'Leerzeilen, Leerzeichen, CRLF'],
  ['Anna Maria\tHuber\nBen\tKaya', ['Anna Maria Huber', 'Ben Kaya'], 'mehrere Zeilen mit Tabulator: ein Name pro Zeile']
]) {
  await p.fill('#namen', text);
  const ist = await p.evaluate(() => window.__gruppen.namen());
  pruef(JSON.stringify(ist) === JSON.stringify(soll), was + ': ' + JSON.stringify(ist));
}
await p.fill('#namen', 'Anna, Ben, Clara, Deniz');
pruef((await p.textContent('#anzahl')) === '4 Namen', 'Zähler bei Kommaliste: ' + await p.textContent('#anzahl'));
await p.selectOption('#groesse', '2'); await p.click('#losen');
pruef((await p.$$eval('.karte', (l) => l.map((k) => k.querySelectorAll('li').length))).join() === '2,2', 'Kommaliste wird ausgelost');

// 3) Meldung statt stummem Knopf
await p.click('#aendern');
for (const [text, was] of [['', 'leeres Feld'], ['Anna', 'ein Name'], ['  \n \n', 'nur Leerzeilen']]) {
  await p.fill('#namen', text); await p.click('#losen');
  const m = await p.$eval('#anzahl', (e) => ({ t: e.textContent, rot: e.classList.contains('fehler'), sichtbar: e.offsetParent !== null }));
  pruef(m.t === 'Trag mindestens zwei Namen ein, einen pro Zeile.' && m.rot && m.sichtbar, was + ': Meldung ' + JSON.stringify(m));
  pruef(await p.isHidden('#ergebnis') && await p.isVisible('#namen'), was + ': keine Gruppen, Eingabe bleibt');
}
await p.fill('#namen', 'Anna\nBen');
pruef((await p.textContent('#anzahl')) === '2 Namen' && !(await p.$eval('#anzahl', (e) => e.classList.contains('fehler'))), 'Meldung verschwindet beim Tippen');
await p.click('#beispiel');
pruef((await p.textContent('#anzahl')) === '22 Namen', 'Beispielnamen: 22');
await p.selectOption('#groesse', '6'); await p.click('#losen');
pruef((await p.$$eval('.karte', (l) => l.map((k) => k.querySelectorAll('li').length))).join() === '6,6,5,5', 'Beispielnamen bei Größe 6: 6, 6, 5, 5');

// 4) 25 Namen in Vierergruppen: am Beamer und am Laptop ohne Scrollen, lange Namen laufen nicht über
const lang = ['Maximilian-Alexander Schillingsfürst', 'Annabelle Schönbächler-Hohenwarter', 'Konstantinos Papadopoulos', ...namenListe(22)];
for (const [w, h] of [[1920, 1080], [1280, 720]]) {
  await p.setViewportSize({ width: w, height: h });
  const gr = await lose(lang, 4);
  pruef(gr.length === 6, w + ': sechs Gruppen');
  await p.waitForTimeout(100);
  const m = await p.evaluate(() => {
    const main = document.querySelector('main');
    const ueber = [...document.querySelectorAll('.karte')].filter((k) => k.scrollWidth > k.clientWidth + 1 || [...k.querySelectorAll('li')].some((li) => li.getBoundingClientRect().right > k.getBoundingClientRect().right + 1)).length;
    const knopf = document.getElementById('nochmal').getBoundingClientRect();
    return { scroll: main.scrollHeight - main.clientHeight, quer: document.documentElement.scrollWidth - innerWidth, ueber, knopfUnten: knopf.bottom, px: parseFloat(getComputedStyle(document.querySelector('.karte ul')).fontSize) };
  });
  pruef(m.scroll <= 1 && m.quer <= 0, `${w}×${h}: alle Gruppen ohne Scrollen (${JSON.stringify(m)})`);
  pruef(m.knopfUnten <= h, `${w}×${h}: „Neu mischen“ sichtbar`);
  pruef(m.ueber === 0, `${w}×${h}: kein Überlauf langer Namen`);
  pruef(m.px >= (w === 1920 ? 32 : 20), `${w}×${h}: Schrift ${m.px} px`);
  await p.screenshot({ path: `/tmp/gruppen_25x4_${w}.png` });
}
await p.setViewportSize({ width: 1280, height: 720 });

// 5) Timer: ungültige Minuten werden mit Meldung abgelehnt
await p.click('#r-timer');
for (const wert of ['', '0', '0.5', '200', '-5', '181', '1.5']) {
  await p.fill('#minuten', wert); await p.click('#start');
  const m = await p.$eval('#t-meldung', (e) => ({ t: e.textContent, sichtbar: !e.hidden && e.offsetParent !== null }));
  pruef(m.sichtbar && m.t === 'Gib eine ganze Zahl von 1 bis 180 ein.', `Minuten „${wert}“: Meldung ${JSON.stringify(m)}`);
  pruef(await p.isHidden('#buehne') && await p.isVisible('#minuten'), `Minuten „${wert}“: Timer startet nicht`);
  pruef(await p.evaluate(() => document.activeElement.id === 'minuten'), `Minuten „${wert}“: Fokus im Feld`);
}
await p.fill('#minuten', '7');
pruef(await p.isHidden('#t-meldung'), 'Meldung verschwindet beim Tippen');
for (const [wert, uhr] of [['1', '01:00'], ['180', '180:00'], ['10', '10:00']]) {
  await p.fill('#minuten', wert); await p.click('#start');
  pruef(await p.isVisible('#buehne') && (await p.textContent('#uhr')) === uhr, `Minuten ${wert}: Uhr ${await p.textContent('#uhr')}`);
  await p.click('#stopp');
}
// Enter startet, aus dem Auftragsfeld und aus dem Minutenfeld
await p.fill('#auftrag', 'Lest den Text und markiert drei Schlüsselwörter.'); await p.fill('#minuten', '5'); await p.press('#auftrag', 'Enter');
pruef(await p.isVisible('#buehne') && (await p.textContent('#uhr')) === '05:00' && (await p.textContent('#auftrag-gross')) === 'Lest den Text und markiert drei Schlüsselwörter.', 'Enter im Auftragsfeld startet');
// Pause hält an, Weiter läuft weiter
await p.click('#pause');
pruef((await p.textContent('#pause')) === 'Weiter', 'Pause: Knopf heißt „Weiter“');
const angehalten = await p.textContent('#uhr'); await p.waitForTimeout(1300);
pruef((await p.textContent('#uhr')) === angehalten, 'Pause: Uhr steht');
await p.click('#pause'); await p.waitForTimeout(1300);
pruef((await p.textContent('#uhr')) !== angehalten && (await p.textContent('#pause')) === 'Pause', 'Weiter: Uhr läuft');
await p.click('#stopp');
await p.press('#minuten', 'Enter');
pruef(await p.isVisible('#buehne'), 'Enter im Minutenfeld startet');
await p.click('#stopp');
await p.fill('#minuten', '0'); await p.press('#auftrag', 'Enter');
pruef(await p.isHidden('#buehne') && await p.isVisible('#t-meldung'), 'Enter mit ungültigen Minuten: Meldung, kein Start');

// 6) Langer Auftrag: Die Uhr bleibt ganz sichtbar; Ziffern in der Textschrift
const auftrag30 = 'Lest in eurer Gruppe den Text auf Seite 48, markiert die fünf wichtigsten Aussagen, einigt euch auf eine gemeinsame Überschrift und schreibt danach drei Fragen auf, die ihr der anderen Gruppe stellen wollt.';
for (const [w, h] of [[1280, 720], [1920, 1080], [390, 844], [1024, 600]]) {
  await p.setViewportSize({ width: w, height: h });
  await p.fill('#auftrag', auftrag30); await p.fill('#minuten', '10'); await p.click('#start');
  await p.waitForTimeout(100);
  const m = await p.evaluate(() => {
    const u = document.getElementById('uhr').getBoundingClientRect(), a = document.getElementById('auftrag-gross').getBoundingClientRect(), k = document.getElementById('pause').getBoundingClientRect(), main = document.querySelector('main');
    return { uhrOben: Math.round(u.top), uhrUnten: Math.round(u.bottom), auftragOben: Math.round(a.top), knopfUnten: Math.round(k.bottom), scroll: main.scrollHeight - main.clientHeight, quer: document.documentElement.scrollWidth - innerWidth, uhrPx: parseFloat(getComputedStyle(document.getElementById('uhr')).fontSize), auftragPx: parseFloat(getComputedStyle(document.getElementById('auftrag-gross')).fontSize), schrift: getComputedStyle(document.getElementById('uhr')).fontFamily };
  });
  pruef(m.uhrOben >= 0 && m.uhrUnten <= h && m.auftragOben >= 0 && m.knopfUnten <= h && m.scroll <= 1 && m.quer <= 0, `${w}×${h}: Auftrag, Uhr und Knöpfe ganz sichtbar ${JSON.stringify(m)}`);
  pruef(m.uhrPx >= 84 && m.auftragPx >= 16, `${w}×${h}: Uhr ${m.uhrPx} px, Auftrag ${m.auftragPx} px`);
  pruef(/^"?Figtree/.test(m.schrift), 'Uhr in der Textschrift: ' + m.schrift);
  await p.screenshot({ path: `/tmp/timer_lang_${w}.png` });
  await p.click('#stopp');
}
// Ohne Auftrag bleibt die Uhr so groß wie bisher möglich
await p.setViewportSize({ width: 1920, height: 1080 });
await p.fill('#auftrag', ''); await p.click('#start');
pruef((await p.$eval('#uhr', (e) => parseFloat(getComputedStyle(e).fontSize))) >= 300, 'Beamer ohne Auftrag: Uhr groß');
await p.click('#stopp');

// 7) Letzte Minute und Ende (Uhr vorstellen)
await p.clock.install();
await p.fill('#minuten', '2'); await p.click('#start');
await p.clock.runFor(61000);
pruef(await p.$eval('#buehne', (e) => e.classList.contains('letzte')) && (await p.textContent('#uhr')) === '00:59', 'letzte Minute: orange, ' + await p.textContent('#uhr'));
await p.clock.runFor(60000);
pruef(await p.$eval('#buehne', (e) => e.classList.contains('aus')) && (await p.textContent('#uhr')) === '00:00' && await p.isHidden('#pause'), 'Ende: rot, 00:00');
await p.click('#stopp');

// 8) Bedienung: Fokusrahmen dunkel mit gelbem Saum, Zielgrößen ab 44 px, nichts gespeichert, nichts nachgeladen
await p.setViewportSize({ width: 390, height: 844 });
await p.click('#r-gruppen'); if (await p.isVisible('#aendern')) await p.click('#aendern');
await p.focus('#namen'); await p.keyboard.press('Tab');
const fokus = await p.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { id: e.id, farbe: s.outlineColor, breite: s.outlineWidth, saum: s.boxShadow }; });
pruef(fokus.farbe === 'rgb(31, 46, 37)' && fokus.breite === '3px' && /242, 193, 78/.test(fokus.saum), 'Fokusrahmen: ' + JSON.stringify(fokus));
for (const reiter of ['gruppen', 'timer']) {
  await p.click('#r-' + reiter);
  const klein = await p.$$eval('button, input, select, textarea', (l) => l.filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map((e) => e.id + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height)));
  pruef(klein.length === 0, reiter + ': Zielgrößen ab 44 px ' + klein.join(', '));
  pruef(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), reiter + ': kein seitliches Scrollen am Handy');
}
const speicher = await p.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch (e) { return 0; } });
pruef(speicher === 0, 'nichts im Browser gespeichert');
pruef(fehler.length === 0, 'keine Fehler in der Konsole: ' + fehler.join(' | '));
pruef(fremd.length === 0, 'keine fremden Anfragen: ' + fremd.join(' | '));
// Knopfnamen wie in Türchen 5
const knoepfe = await p.evaluate(() => ['losen', 'nochmal', 'start', 'pause', 'beispiel'].map((id) => document.getElementById(id).textContent).join('|'));
pruef(knoepfe === 'Gruppen auslosen|Neu mischen|Timer starten|Pause|Beispielnamen einfügen', 'Knopfnamen unverändert: ' + knoepfe);
console.log(`Gruppen und Timer: ${ok} bestanden, ${nicht} nicht`);
await b.close();

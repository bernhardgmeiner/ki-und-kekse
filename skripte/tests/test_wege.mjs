// Test für Wege und Bedienung: Navigation am Türchen-Ende, verlinkte Verweise, Sperre im HTML, Kopieren, Meldung.
// Erwartet einen Server auf localhost:8765 mit _site/ als Wurzel (nach node bauen.mjs).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const B = 'http://localhost:8765';
const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../_site');
const TEXTE = path.join(SITE, '../texte');
let ok = 0, nicht = 0; const pruef = (c, t) => { if (c) ok++; else { nicht++; console.log('FEHLER:', t); } };

const start = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const adressen = JSON.parse(start.match(/window\.KK=(\{.*?\});/)[1]).tueren;
const titel = fs.readdirSync(TEXTE).filter((f) => /^\d\d\.md$/.test(f)).sort().map((f) => fs.readFileSync(path.join(TEXTE, f), 'utf8').match(/^titel:\s*(.+)$/m)[1].trim());
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = adressen.map((a) => fs.readFileSync(path.join(SITE, a, 'index.html'), 'utf8'));

// Sperre im HTML: Kein Türchen nennt Titel oder Adresse eines späteren, die Startseite keinen Titel
for (let n = 1; n <= 24; n++) {
  for (let m = n + 1; m <= 24; m++) {
    pruef(!html[n - 1].includes(`/${adressen[m - 1]}/`), `Türchen ${n} enthält die Adresse von Türchen ${m}`);
    pruef(!html[n - 1].includes(esc(titel[m - 1])) || titel[n - 1].includes(titel[m - 1]), `Türchen ${n} enthält den Titel von Türchen ${m}`);
  }
  pruef(!start.includes(`>${esc(titel[n - 1])}<`), `Startseite enthält den Titel von Türchen ${n}`);
}

// Navigation am Ende und Verweise im gebauten HTML
for (let n = 1; n <= 24; n++) {
  const nav = (html[n - 1].match(/<nav class="weiter"[\s\S]*?<\/nav>/) || [''])[0];
  pruef(nav.includes('>Alle Türchen</a>'), `Türchen ${n}: „Alle Türchen“ fehlt`);
  pruef(n === 1 ? !nav.includes('class="voriges"') : nav.includes(`href="../${adressen[n - 2]}/"`) && nav.includes(`Türchen ${n - 1}: ${esc(titel[n - 2])}`), `Türchen ${n}: Link zum vorigen`);
  pruef(n === 24 ? !nav.includes('class="naechstes"') : /<a class="naechstes" hidden href="\.\.\/#tuer-\d+">/.test(nav) && nav.includes(`#tuer-${n + 1}"`), `Türchen ${n}: Link zum nächsten (versteckt, ohne Adresse)`);
  // Verweise: nur auf frühere Türchen, nie in Prompt-Box, Überschrift oder Tabellenkopf
  const text = (html[n - 1].match(/<div class="text">[\s\S]*?<\/article>/) || [''])[0].replace(/<nav class="weiter"[\s\S]*?<\/nav>/, '');
  for (const m of text.matchAll(/<a href="\.\.\/([a-z0-9-]+)\/">Türchen[\s ](\d+)<\/a>/g)) {
    pruef(+m[2] < n && adressen[+m[2] - 1] === m[1], `Türchen ${n}: Verweis auf Türchen ${m[2]} zeigt auf ${m[1]}`);
  }
  for (const stueck of text.match(/<pre>[\s\S]*?<\/pre>|<h\d>[\s\S]*?<\/h\d>|<th>[\s\S]*?<\/th>/g) || []) pruef(!/<a [^>]*>Türchen/.test(stueck), `Türchen ${n}: Verweis in Prompt-Box, Überschrift oder Tabellenkopf verlinkt`);
  const ohneGeschuetztes = text.replace(/<pre>[\s\S]*?<\/pre>|<h\d>[\s\S]*?<\/h\d>|<th>[\s\S]*?<\/th>|<a [\s\S]*?<\/a>/g, '');
  for (const m of ohneGeschuetztes.matchAll(/Türchen[\s ](\d{1,2})(?!\d)/g)) pruef(!(+m[1] >= 1 && +m[1] < n), `Türchen ${n}: Verweis auf Türchen ${m[1]} ist nicht verlinkt`);
}
pruef((html[23].match(/<a href="\.\.\/[a-z0-9-]+\/">Türchen/g) || []).length >= 5, 'Türchen 24: Verweise im Tagesplan verlinkt');
pruef(/<pre>[^<]*\(Türchen 4\)/.test(html[23]), 'Türchen 24: Plan in der Prompt-Box bleibt reiner Text');
pruef(/<a href="\.\.\/[a-z0-9-]+\/">Türchen 13<\/a>/.test(html[15]), 'Türchen 16: Verweis auf Türchen 13 verlinkt');
pruef(/<a href="\.\.\/[a-z0-9-]+\/">Türchen 5<\/a>/.test(html[19]), 'Türchen 20: Verweis auf Türchen 5 verlinkt');
pruef(html.every((h) => /<div class="meldung" role="status"><\/div>/.test(h)) && /<div class="meldung" role="status"><\/div>/.test(start), 'Statusbereich steht auf jeder Seite im HTML');
pruef(/<noscript>/.test(start), 'noscript-Hinweis auf der Startseite');
pruef(!/Mitternacht/.test(html.join('').replace(/<div class="text">[\s\S]*?<\/article>/g, '')), 'Sperr-Hinweis nennt 0 Uhr');

// Im Browser
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const breite of [390, 1280]) {
  const ctx = await b.newContext({ viewport: { width: breite, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage(); const fehler = [];
  p.on('pageerror', (e) => fehler.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') fehler.push(m.text()); });
  await p.clock.setFixedTime(new Date('2026-12-08T09:00:00Z'));
  // Türchen 8 am 8.12.: nächstes bleibt versteckt
  await p.goto(`${B}/${adressen[7]}/`);
  pruef(await p.isVisible('.weiter .voriges') && await p.isVisible('.weiter .alle') && !(await p.isVisible('.weiter .naechstes')), `${breite}: Türchen 8 zeigt voriges und alle, aber nicht das nächste`);
  // Türchen 7: nächstes sichtbar und führt zu Türchen 8
  await p.goto(`${B}/${adressen[6]}/`);
  pruef(await p.isVisible('.weiter .naechstes'), `${breite}: Türchen 7 zeigt den Link zu Türchen 8`);
  await p.click('.weiter .naechstes'); await p.waitForURL(`${B}/${adressen[7]}/`, { timeout: 5000 }).catch(() => {});
  pruef(p.url() === `${B}/${adressen[7]}/`, `${breite}: „Türchen 8 →“ landet auf Türchen 8 (${p.url()})`);
  await p.goBack(); pruef(p.url() === `${B}/${adressen[6]}/`, `${breite}: Zurück führt wieder zu Türchen 7 (${p.url()})`);
  // Sprung auf ein geschlossenes Türchen bleibt auf der Startseite
  await p.goto(`${B}/#tuer-9`); await p.waitForTimeout(300);
  pruef(p.url() === `${B}/#tuer-9` && await p.isVisible('.tueren'), `${breite}: #tuer-9 öffnet am 8.12. nichts`);
  // Gesperrtes Türchen: keine Navigation sichtbar, Hinweis mit 0 Uhr
  await p.goto(`${B}/${adressen[19]}/`);
  pruef(!(await p.isVisible('.weiter')) && /um 0 Uhr\./.test(await p.textContent('.gesperrt p')), `${breite}: Türchen 20 gesperrt, Hinweis „um 0 Uhr“`);
  // Meldung nennt das heutige Türchen; Statusbereich war schon vorher da
  await p.goto(`${B}/`);
  pruef(await p.locator('.meldung[role=status]').count() === 1 && (await p.textContent('.meldung')) === '', `${breite}: leerer Statusbereich beim Laden`);
  await p.click('.tueren li:nth-child(12) .tuer');
  pruef((await p.textContent('.meldung')) === 'Türchen 12 öffnet sich am 12. Dezember. Heute ist Türchen 8 dran.', `${breite}: Meldung nennt das heutige Türchen`);
  // Kopieren
  await p.goto(`${B}/${adressen[0]}/`);
  const k = p.locator('.kopieren').first(); await k.click(); await p.waitForTimeout(200);
  pruef((await k.textContent()) === 'Kopiert ✓' && /ist-kopiert/.test(await k.getAttribute('class')) && (await k.locator('span').getAttribute('aria-live')) === 'polite', `${breite}: Rückmeldung „Kopiert ✓“`);
  pruef((await p.evaluate(() => navigator.clipboard.readText())) === await p.locator('.prompt pre').first().textContent(), `${breite}: Zwischenablage enthält den Prompt`);
  await p.waitForTimeout(2200); pruef((await k.textContent()) === 'Kopieren' && !/ist-kopiert/.test(await k.getAttribute('class')), `${breite}: Knopf springt zurück`);
  // Tabellen: kein seitliches Scrollen der Seite, Rahmen nur mit Namen, wenn er scrollt
  await p.goto(`${B}/?vorschau=probe-7k4m2x`);
  for (const n of [3, 6, 13, 17, 20, 21, 24]) {
    await p.goto(`${B}/${adressen[n - 1]}/`);
    const r = await p.evaluate(() => ({ seite: document.documentElement.scrollWidth <= document.documentElement.clientWidth, rahmen: [...document.querySelectorAll('.tabelle:not(.karten)')].map((e) => [e.scrollWidth > e.clientWidth + 1, e.getAttribute('role') === 'region' && e.hasAttribute('tabindex') && !!e.getAttribute('aria-label')]) }));
    pruef(r.seite, `${breite}: Türchen ${n} scrollt seitlich`);
    pruef(r.rahmen.every(([scrollt, benannt]) => scrollt === benannt), `${breite}: Türchen ${n}: Tabellen-Rahmen benannt genau dann, wenn er scrollt`);
  }
  await p.goto(`${B}/?vorschau=aus`);
  pruef(fehler.length === 0, `${breite}: Konsolenfehler: ${fehler.join(' | ')}`);
  await ctx.close();
}
await b.close();
console.log(`${ok} bestanden, ${nicht} fehlgeschlagen`);
process.exit(nicht ? 1 : 0);

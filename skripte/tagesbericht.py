#!/usr/bin/env python3
"""Tagesbericht KI & Kekse (advent.bernhardgmeiner.com) aus GoatCounter.

Aufruf: python3 tagesbericht.py --token-datei .gc_token --aus ausgabe/ [--tag JJJJ-MM-TT]
Ohne --tag: gestern (Wiener Zeit). Schreibt daten.json, mail.html, verlauf.png, tuerchen.png
und gibt eine Zeile mit den Kernzahlen aus.
"""
import argparse, json, os, re, time, urllib.request, urllib.parse
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo

SITE = "kiundkekse"
WIEN = ZoneInfo("Europe/Vienna")
START = date(2026, 11, 21)        # Seite live seit 21.11.2026
KALENDER = date(2026, 12, 1)      # Türchen 1
BESUCH_AB = date(2026, 12, 3)     # erster ganzer Tag mit dem Zähler „besuch“ (eingebaut 2.12., ca. 17:10)
STICKER_AB = date(2026, 12, 4)    # Instagram-Sticker auf der Startseite live seit 4.12., ca. 8:00 (Ereignis „instagram-sticker“)
GRUEN, GELB, GRAU = "#1f5c3f", "#e2a72e", "#9aa59f"
WT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
WT_LANG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
MONAT = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
LAND = {"Austria": "Österreich", "Germany": "Deutschland", "Switzerland": "Schweiz", "United States": "USA", "Italy": "Italien",
        "Netherlands": "Niederlande", "France": "Frankreich", "Hungary": "Ungarn", "Czechia": "Tschechien", "Slovenia": "Slowenien",
        "Croatia": "Kroatien", "Poland": "Polen", "Slovakia": "Slowakei", "Spain": "Spanien", "Sweden": "Schweden",
        "United Kingdom": "Großbritannien", "Belgium": "Belgien", "Luxembourg": "Luxemburg", "Liechtenstein": "Liechtenstein", "": "unbekannt"}
GROESSE = {"phone": "Handy", "tablet": "Tablet", "desktop": "Computer", "desktophd": "Computer", "unknown": "unbekannt"}
HERKUNFT = {"": "direkt, App oder Messenger", "l.instagram.com": "Instagram", "www.instagram.com": "Instagram",
            "www.linkedin.com": "LinkedIn", "com.linkedin.android": "LinkedIn", "lnkd.in": "LinkedIn",
            "go.bsky.app": "Bluesky", "bsky.app": "Bluesky", "www.facebook.com": "Facebook", "m.facebook.com": "Facebook",
            "l.facebook.com": "Facebook", "linktr.ee": "Linktree", "www.virtuelle-ph.at": "Virtuelle PH",
            "teams.public.onecdn.static.microsoft": "Microsoft Teams", "Google": "Google", "com.google.android.gm": "Gmail"}


def api(token, pfad, **q):
    url = f"https://{SITE}.goatcounter.com/api/v0/{pfad}?" + urllib.parse.urlencode(q)
    for versuch in range(4):
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                time.sleep(0.6)
                return json.load(r)
        except Exception as e:
            if versuch == 3:
                raise RuntimeError(f"{pfad}: {e}")
            time.sleep(3 * (versuch + 1))


def utc(d, ende=False):
    t = datetime(d.year, d.month, d.day, 23, 59, 59) if ende else datetime(d.year, d.month, d.day)
    t = t.replace(tzinfo=WIEN).astimezone(ZoneInfo("UTC"))
    jetzt = datetime.now(ZoneInfo("UTC")) - timedelta(minutes=3)
    return min(t, jetzt).replace(second=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def kurz(d):
    return f"{d.day}.{d.month}."


def lang(d):
    return f"{WT_LANG[d.weekday()]}, {d.day}. {MONAT[d.month - 1]}"


def zusammen(liste, karte):
    out = {}
    for e in liste:
        n = karte.get(e["name"], e["name"]) if karte else e["name"]
        out[n] = out.get(n, 0) + e["count"]
    return sorted(out.items(), key=lambda kv: -kv[1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--token-datei", required=True)
    ap.add_argument("--aus", required=True)
    ap.add_argument("--tag")
    a = ap.parse_args()
    token = open(a.token_datei).read().strip()
    os.makedirs(a.aus, exist_ok=True)
    tag = date.fromisoformat(a.tag) if a.tag else datetime.now(WIEN).date() - timedelta(days=1)
    tage = [START + timedelta(days=i) for i in range((tag - START).days + 1)]

    hits = api(token, "stats/hits", start=utc(START), end=utc(tag, True), limit=100).get("hits", [])
    seiten, besuch, sticker = {}, {}, {}
    for h in hits:
        serie = {s["day"]: s.get("daily", 0) for s in h.get("stats", [])}
        if h.get("event"):
            if h["path"] == "besuch":
                besuch = serie
            elif h["path"] == "instagram-sticker":
                sticker = serie
            continue
        seiten[h["path"]] = {"titel": h.get("title", ""), "serie": serie}
    pro_tag = {d.isoformat(): sum(s["serie"].get(d.isoformat(), 0) for s in seiten.values()) for d in tage}

    q = dict(start=utc(tag), end=utc(tag, True), limit=20)
    herkunft = zusammen(api(token, "stats/toprefs", **q).get("stats", []), HERKUNFT)
    laender = zusammen(api(token, "stats/locations", **q).get("stats", []), LAND)
    g2 = {}
    for s in api(token, "stats/sizes", **q).get("stats", []):
        if s["count"]:
            n = GROESSE.get(s.get("id") or "unknown", s.get("id") or "unbekannt")
            g2[n] = g2.get(n, 0) + s["count"]
    geraete = sorted(g2.items(), key=lambda kv: -kv[1])

    def nummer(titel, pfad):
        m = re.search(r"Türchen (\d+)", titel or "")
        return int(m.group(1)) if m else (0 if pfad == "/" else None)
    tuerchen = []
    for pfad, s in seiten.items():
        n = nummer(s["titel"], pfad)
        if n:
            tuerchen.append({"n": n, "pfad": pfad, "titel": s["titel"].split(" – ")[0], "tag": s["serie"].get(tag.isoformat(), 0),
                             "gesamt": sum(s["serie"].values())})
    tuerchen.sort(key=lambda t: t["n"])
    seiten_tag = sorted(((("Startseite" if p == "/" else (s["titel"].split(" – ")[0] or p)) + ("" if p == "/" else f" (Türchen {nummer(s['titel'], p)})" if nummer(s['titel'], p) else ""),
                          s["serie"].get(tag.isoformat(), 0)) for p, s in seiten.items()), key=lambda kv: -kv[1])
    seiten_tag = [x for x in seiten_tag if x[1]]

    vortag = (tag - timedelta(days=1)).isoformat()
    erg = {
        "tag": tag.isoformat(), "erstellt": datetime.now(WIEN).strftime("%Y-%m-%d %H:%M"),
        "besuche": pro_tag[tag.isoformat()], "besuche_vortag": pro_tag.get(vortag, 0),
        "personen": besuch.get(tag.isoformat()) if tag >= BESUCH_AB else None,
        "personen_vortag": besuch.get(vortag) if tag - timedelta(days=1) >= BESUCH_AB else None,
        "besuche_kalender": sum(v for k, v in pro_tag.items() if date.fromisoformat(k) >= KALENDER),
        "sticker": sticker.get(tag.isoformat(), 0) if tag >= STICKER_AB else None,
        "sticker_vortag": sticker.get(vortag) if tag - timedelta(days=1) >= STICKER_AB else None,
        "sticker_gesamt": sum(v for k, v in sticker.items() if date.fromisoformat(k) <= tag),
        "personen_tage": sum(v for k, v in besuch.items() if date.fromisoformat(k) >= BESUCH_AB and date.fromisoformat(k) <= tag),
        "pro_tag": pro_tag, "besuch": {k: v for k, v in besuch.items() if date.fromisoformat(k) >= BESUCH_AB},
        "tuerchen": tuerchen, "seiten": seiten_tag, "herkunft": herkunft, "laender": laender, "geraete": geraete,
    }
    heute_tuer = next((t for t in tuerchen if t["n"] == tag.day and tag.month == 12), None)
    erg["tuer_des_tages"] = heute_tuer
    json.dump(erg, open(os.path.join(a.aus, "daten.json"), "w"), ensure_ascii=False, indent=1)
    diagramme(erg, tage, a.aus)
    open(os.path.join(a.aus, "mail.html"), "w", encoding="utf-8").write(mail(erg))
    print(json.dumps({"tag": erg["tag"], "personen": erg["personen"], "besuche": erg["besuche"], "sticker": erg["sticker"],
                      "besuche_vortag": erg["besuche_vortag"], "seit_1_12": erg["besuche_kalender"]}, ensure_ascii=False))


def diagramme(erg, tage, aus):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib import font_manager
    namen = {f.name for f in font_manager.fontManager.ttflist}
    plt.rcParams.update({"font.family": "Inter" if "Inter" in namen else "DejaVu Sans", "font.size": 11,
                         "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
                         "axes.edgecolor": "#c9c9c9", "axes.grid": True, "axes.grid.axis": "y", "grid.color": "#ececec",
                         "xtick.color": "#555", "ytick.color": "#777"})
    # 1) Verlauf: Seitenbesuche pro Tag (Balken), Personen pro Tag (Punkte), ab 21.11.
    fig, ax = plt.subplots(figsize=(8, 3.4), dpi=200)
    x = list(range(len(tage)))
    werte = [erg["pro_tag"][d.isoformat()] for d in tage]
    farben = [GELB if d.isoformat() == erg["tag"] else (GRUEN if d >= KALENDER else GRAU) for d in tage]
    ax.bar(x, werte, color=farben, width=0.72, zorder=2, label="Seitenbesuche")
    px = [i for i, d in enumerate(tage) if d.isoformat() in erg["besuch"]]
    if px:
        ax.plot(px, [erg["besuch"][tage[i].isoformat()] for i in px], color="#111", marker="o", ms=5, lw=2, zorder=3,
                label="Personen")
    for i, v in enumerate(werte):
        if tage[i] >= KALENDER and v:
            ax.annotate(str(v), (i, v), xytext=(0, 3), textcoords="offset points", ha="center", fontsize=8, color="#333")
    schritt = 1 if len(tage) <= 16 else 2
    ax.set_xticks([i for i in x if (len(tage) - 1 - i) % schritt == 0],
                  [kurz(tage[i]) for i in x if (len(tage) - 1 - i) % schritt == 0], fontsize=8)
    ax.set_ylim(0, max(werte + [1]) * 1.18); ax.set_axisbelow(True)
    ax.yaxis.get_major_locator().set_params(integer=True)
    ax.set_title("Seitenbesuche pro Tag seit dem Livegang (grau: vor dem 1.12.)", loc="left", fontsize=12, color="#222", pad=24)
    if px:
        ax.legend(frameon=False, loc="lower left", bbox_to_anchor=(0, 1.0), ncol=2, fontsize=9, borderaxespad=0.1)
    fig.tight_layout(); fig.savefig(os.path.join(aus, "verlauf.png")); plt.close(fig)
    # 2) Türchen: Besuche insgesamt je Türchen, Anteil am Berichtstag hervorgehoben
    t = erg["tuerchen"]
    fig, ax = plt.subplots(figsize=(8, 2.9), dpi=200)
    if t:
        xs = [z["n"] for z in t]
        ax.bar(xs, [z["gesamt"] - z["tag"] for z in t], color=GRUEN, width=0.7, zorder=2, label="vorher")
        ax.bar(xs, [z["tag"] for z in t], bottom=[z["gesamt"] - z["tag"] for z in t], color=GELB, width=0.7, zorder=2,
               label=f"am {kurz(date.fromisoformat(erg['tag']))}")
        for z in t:
            ax.annotate(str(z["gesamt"]), (z["n"], z["gesamt"]), xytext=(0, 3), textcoords="offset points", ha="center", fontsize=8)
        ax.set_xticks(range(1, 25), [str(n) for n in range(1, 25)], fontsize=8)
        ax.set_xlim(0.4, 24.6)
        ax.set_xlabel("Türchen", fontsize=9, color="#555")
        ax.set_ylim(0, max(z["gesamt"] for z in t) * 1.2)
        ax.legend(frameon=False, loc="lower left", bbox_to_anchor=(0, 1.0), ncol=2, fontsize=9, borderaxespad=0.1)
    ax.set_axisbelow(True); ax.yaxis.get_major_locator().set_params(integer=True)
    ax.set_title("Besuche je Türchen seit dem Öffnen", loc="left", fontsize=12, color="#222", pad=24)
    fig.tight_layout(); fig.savefig(os.path.join(aus, "tuerchen.png")); plt.close(fig)


def esc(t):
    return str(t).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def aenderung(neu, alt):
    if alt in (None, 0) or neu is None:
        return ""
    d = neu - alt
    farbe = "#1d8a4f" if d > 0 else ("#c0392b" if d < 0 else "#777")
    return f'<span style="color:{farbe};font-weight:600">{"+" if d >= 0 else "−"}{abs(round(100 * d / alt))} %</span> zum Vortag ({alt})'


def mail(erg):
    tag = date.fromisoformat(erg["tag"])
    def karte(titel, zahl, unter, farbe=GRUEN):
        return (f'<td style="width:33%;padding:5px;vertical-align:top"><div style="border:1px solid #e3e3e3;border-top:4px solid {farbe};'
                f'border-radius:10px;padding:12px 14px;background:#fff"><div style="font-size:12px;color:#555">{titel}</div>'
                f'<div style="font-size:30px;font-weight:700;color:#111;line-height:1.15;margin-top:3px">{zahl}</div>'
                f'<div style="font-size:11.5px;color:#777;margin-top:2px">{unter}</div></div></td>')
    if erg["personen"] is not None:
        k1 = karte("Personen", erg["personen"], aenderung(erg["personen"], erg["personen_vortag"]) or "eine Person zählt einmal pro 8 Stunden", "#111")
    else:
        k1 = karte("Personen", "–", "gezählt ab 3.12.; bis dahin nur geschätzt", "#111")
    k2 = karte("Seitenbesuche", erg["besuche"], aenderung(erg["besuche"], erg["besuche_vortag"]) or "Startseite und Türchen zusammen")
    t = erg["tuer_des_tages"]
    k3 = karte(f"Türchen {tag.day}" if t else "Seit 1.12.", t["tag"] if t else erg["besuche_kalender"],
               esc(t["titel"]) if t else "Seitenbesuche insgesamt", GELB)

    def liste(titel, eintraege, n=6):
        if not eintraege:
            return f'<p style="margin:10px 0 0;font-size:13px;color:#888">{titel}: keine Daten</p>'
        zeilen = "".join(f'<tr><td style="padding:3px 8px 3px 0;font-size:13px;color:#333">{esc(name)}</td>'
                         f'<td style="padding:3px 0;font-size:13px;color:#111;text-align:right;font-weight:600">{c}</td></tr>' for name, c in eintraege[:n])
        return (f'<div style="font-size:11.5px;color:#888;text-transform:uppercase;letter-spacing:.5px;margin:12px 0 2px">{titel}</div>'
                f'<table style="border-collapse:collapse;width:100%">{zeilen}</table>')

    gesamt = (f'Seit Türchen 1 insgesamt <b>{erg["besuche_kalender"]}</b> Seitenbesuche'
              + (f', dazu <b>{erg["personen_tage"]}</b> gezählte Personen-Tage seit 3.12. (wer an zwei Tagen kommt, zählt zweimal)' if erg["personen_tage"] else '')
              + '.')
    if erg["sticker"] is not None:
        gesamt += (f' Auf den Instagram-Sticker der Startseite haben <b>{erg["sticker"]}</b> Personen getippt'
                   + (f' (Vortag {erg["sticker_vortag"]})' if erg["sticker_vortag"] is not None else ' (erster Tag, live ab etwa 8 Uhr)')
                   + (f', seit dem 4.12. insgesamt <b>{erg["sticker_gesamt"]}</b>' if erg["sticker_gesamt"] != erg["sticker"] else '')
                   + '.')
    return f'''<div style="font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;background:#f6f4ee;padding:18px 10px"><div style="max-width:700px;margin:0 auto">
<div style="font-size:13px;color:#888">KI &amp; Kekse · Tagesbericht</div>
<h1 style="font-size:23px;margin:3px 0 12px;color:{GRUEN}">{lang(tag)}</h1>
<table style="width:100%;border-collapse:collapse;margin:0 -5px"><tr>{k1}{k2}{k3}</tr></table>
<p style="font-size:13.5px;color:#333;margin:12px 2px">{gesamt}</p>
<div style="background:#fff;border:1px solid #e3e3e3;border-radius:10px;padding:8px;margin:12px 0"><img src="cid:att0" alt="Seitenbesuche und Personen pro Tag" style="width:100%;display:block"></div>
<div style="background:#fff;border:1px solid #e3e3e3;border-radius:10px;padding:8px;margin:12px 0"><img src="cid:att1" alt="Besuche je Türchen" style="width:100%;display:block"></div>
<div style="background:#fff;border:1px solid #e3e3e3;border-left:4px solid {GRUEN};border-radius:10px;padding:12px 16px;margin:12px 0">
<div style="font-size:15px;font-weight:700;color:#111">Am {kurz(tag)} im Detail</div>
<table style="width:100%;border-collapse:collapse"><tr><td style="vertical-align:top;width:56%;padding-right:16px">{liste("Meistbesuchte Seiten", erg["seiten"], 8)}</td>
<td style="vertical-align:top">{liste("Herkunft", erg["herkunft"])}{liste("Länder", erg["laender"], 5)}{liste("Geräte", erg["geraete"], 3)}</td></tr></table>
<div style="margin-top:10px;font-size:12px"><a href="https://kiundkekse.goatcounter.com" style="color:{GRUEN}">Alle Details in GoatCounter</a></div></div>
<p style="font-size:11px;color:#999;margin-top:14px">Gezählt mit GoatCounter (ohne Cookies). Ein Seitenbesuch ist eine Person auf einer Seite innerhalb von acht Stunden; wer Startseite und Türchen öffnet, zählt zweimal. „Personen“ zählt jede Person einmal pro acht Stunden, egal wie viele Seiten sie öffnet. „Direkt, App oder Messenger“ heißt: ohne Herkunftsangabe, oft aus der Instagram-App oder aus Messengern. Erstellt am {erg["erstellt"]}.</p>
</div></div>'''


if __name__ == "__main__":
    main()

# MaryTTS

Gibt Gladys eine freie, lokale Stimme mit **MaryTTS**, dem Open-Source-
Sprachsynthese-Server des DFKI (Deutsches Forschungszentrum für Künstliche
Intelligenz) und der Universität des Saarlandes. Er läuft auf einem Rechner in
deinem Netzwerk, ohne Internet und ohne Grafikkarte: Die Texte bleiben bei dir.
Die Durchsagen der Szenen werden damit auf deinen Lautsprechern gesprochen.

## Was du bekommst

- Eine **Stimme für Gladys** (Gladys 5.3.0 oder neuer): Einmal ausgewählt,
  spricht die Szenenaktion **Auf einem Lautsprecher sprechen** mit MaryTTS auf
  deinen Lautsprechern (Sonos, Google Cast, AirPlay…).
- **Französische, englische und deutsche** Stimmen (MaryTTS hat keine spanische
  Stimme: siehe Grenzen). Jeder Benutzer hört seine Sprache, mit der für sie
  gewählten Stimme.
- **Eine Stimme pro Sprache**, unter den auf deinem Server installierten (die
  erste der Sprache als Standard), eine **Geschwindigkeit** und ein optionaler
  **Audioeffekt** (Roboter, Flüstern, Stadion, Chor, Kampfpilot).
- Die Schaltflächen **Stimme testen**, **Stimmen anzeigen** und **Server
  prüfen** in der Konfiguration.
- Zwei Szenenauslöser: **MaryTTS-Server nicht verfügbar** und
  **MaryTTS-Server wieder da**, zum Beispiel um gewarnt zu werden, wenn keine
  Durchsagen mehr gesprochen werden können.

## Bevor du anfängst

- Starte einen MaryTTS-5.x-Server auf einem Rechner in deinem Netzwerk. Am
  einfachsten ist das Docker-Image der Community, das schon französische,
  englische und deutsche Stimmen enthält (etwa 400 MB, 500 MB Arbeitsspeicher):
  `docker run -d --restart unless-stopped -p 59125:59125 synesthesiam/marytts:5.2`.
- Oder installiere MaryTTS von Hand von
  [github.com/marytts/marytts](https://github.com/marytts/marytts) (Java) und
  füge Stimmen mit seinem Installer hinzu.
- Der Server lauscht auf Port **59125**. Seine Webseite unter
  `http://<host>:59125` lässt dich die Stimmen ausprobieren.
- Nicht mit dem DFKI oder dem MaryTTS-Projekt verbunden.

## Konfiguration

1. Installiere die Integration und öffne dann ihren Reiter **Konfiguration**.
2. **Serveradresse**: die Adresse deines MaryTTS-Servers, zum Beispiel
   `http://<host>:59125`. Ein einfaches `host:port` wird mit `http://` ergänzt.
3. **Stimme für Französisch / Englisch / Deutsch / Spanisch** (optional): der
   Name einer auf dem Server installierten Stimme, zum Beispiel
   `upmc-pierre-hsmm`, `cmu-slt-hsmm` oder `dfki-pavoque-neutral-hsmm`. Leer: die
   erste Stimme des Servers in dieser Sprache.
4. **Geschwindigkeit** (viel langsamer bis viel schneller) und **Audioeffekt**
   (standardmäßig keiner).
5. Speichere, drücke dann **Stimmen anzeigen**, um die Stimmen des Servers zu
   sehen, **Server prüfen**, um seine Version zu sehen, und **Stimme testen**,
   um zu prüfen, ob ein Clip zurückkommt (Sekunden Ton und benötigte Zeit; die
   Schaltfläche spielt ihn nicht ab).
6. Öffne **Integrationen → Künstliche Intelligenz** und wähle MaryTTS in der
   Karte **Stimme**.

## In Szenen verwenden

Füge einer Szene die Aktion **Auf einem Lautsprecher sprechen** hinzu, wähle
einen Lautsprecher und gib den Text ein. Gladys fragt diese Integration nach
dem Clip und liefert ihn dann im lokalen Netzwerk an den Lautsprecher.

Die Auslöser **MaryTTS-Server nicht verfügbar** (der Server antwortet nicht
mehr) und **MaryTTS-Server wieder da** starten eine Szene, zum Beispiel um dir
eine Nachricht zu schicken. Der Server wird alle 5 Minuten geprüft.

Der Sprachassistent von Gladys bleibt mit einer Stimmintegration textbasiert:
Seine Seite läuft über HTTPS, und der Clip wird im lokalen Netzwerk über HTTP
geliefert, was der Browser blockiert. Das ist eine Grenze von Gladys, für jede
Stimmintegration gleich.

## Grenzen

- **Keine spanische Stimme** in MaryTTS: Eine Durchsage auf Spanisch schlägt
  fehl, außer du wählst irgendeine Stimme unter **Stimme für Spanisch** (sie
  liest Spanisch dann mit ihrem eigenen Akzent).
- Die Stimmen von MaryTTS sind klar, aber synthetisch, älter als neuronale
  Stimmen.
- **Gladys wartet 30 Sekunden** auf den Clip. MaryTTS ist schnell: gemessen
  0,3 s für einen Satz, 7 bis 15 s für die 2.000 Zeichen, die Gladys erlaubt.
- Die Clips sind WAV (16 oder 48 kHz je nach Stimme). Gladys lehnt Clips über
  5 MB ab: Ein längerer Clip wird auf eine niedrigere Rate umgerechnet.
- Ein schon erzeugter Clip (gleicher Text, Stimme, Geschwindigkeit und Effekt)
  bleibt im Speicher (die 16 letzten), und eine Durchsage auf mehreren
  Lautsprechern fragt den Server nur einmal.
- Die Geschwindigkeit läuft über SSML; der Effekt wird von MaryTTS auf den
  ganzen Clip angewendet.

## Fehlerbehebung

- Die **Überwachung** zeigt, ob der Server antwortet, seine Version und die Zahl
  seiner Stimmen.
- Eine fehlgeschlagene Durchsage wird in die **Logs** der Integration
  geschrieben, mit dem Grund, den der Server nennt (Stimme nicht installiert,
  keine Antwort rechtzeitig…). Der gesprochene Text wird nie geschrieben.
- „Nicht erreichbar“: Prüfe die Adresse und den Port (standardmäßig 59125) und
  ob der Port des Containers veröffentlicht ist.
- „Nicht installiert“: Der Stimmenname hat einen Tippfehler, oder die Stimme
  wurde vom Server entfernt. **Stimmen anzeigen** gibt die genauen Namen.
- Mehr Details im Debug: Stelle die Protokollstufe der Integration auf debug.

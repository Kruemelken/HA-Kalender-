# Paddy Calendar

Ein lokaler Kalender für Home Assistant mit einer ausdrucksstarken Lovelace-Karte. Termine bleiben in Home Assistant gespeichert; ein Cloudkonto oder externer Kalenderdienst ist nicht erforderlich.

## Highlights

- Monatskalender mit Heute-Markierung, Tagesauswahl und Terminhinweisen
- Tagesagenda mit Uhrzeit, Beschreibung und Ort
- Schnellüberblick zu heutigen Terminen, nächstem Termin und Monatsterminen
- Optionale Wetteranzeige, wenn eine Home-Assistant-Wetter-Entität angegeben wird
- Termine direkt in der Karte erstellen, als ganztägig anlegen und löschen
- Kalender-Entität für andere Kalender konfigurierbar (diese werden schreibgeschützt angezeigt)
- Persistente Speicherung über Home Assistants internen Store
- Mobile Darstellung und Farben passend zum Home-Assistant-Theme

## Installation

### Manuell

1. Kopiere `custom_components/paddy_calendar` in dein Home-Assistant-Konfigurationsverzeichnis unter `config/custom_components/paddy_calendar`.
2. Kopiere `www/paddy-calendar/paddy-calendar.js` nach `config/www/paddy-calendar/paddy-calendar.js`.
3. Starte Home Assistant neu und füge **Paddy Calendar** unter **Einstellungen → Geräte & Dienste → Integration hinzufügen** hinzu.
4. Registriere die Lovelace-Ressource unter **Einstellungen → Dashboards → Ressourcen**:
   - URL: `/local/paddy-calendar/paddy-calendar.js`
   - Ressourcentyp: **JavaScript-Modul**
5. Füge die Karte im Dashboard über **Manuelle Karte** hinzu:

```yaml
type: custom:paddy-calendar-card
title: Familienkalender
```

Optional kann die Karte eine andere Kalender-Entität anzeigen. Fremde Kalender sind schreibgeschützt. Ein Wetter-Entity zeigt zusätzlich Temperatur und Zustand:

```yaml
type: custom:paddy-calendar-card
title: Familienkalender
entity: calendar.familienkalender
weather_entity: weather.home
```

`entity` ist optional und verwendet standardmäßig `calendar.paddy_calendar`. Das Anlegen und Löschen von Terminen ist für diesen lokalen Kalender verfügbar.

## Kalender-Services

- `paddy_calendar.create_event`: Termin mit Titel und Datum oder Datum/Uhrzeit anlegen. Optional: Beschreibung und Ort. Ganztägige Termine verwenden ein exklusives Enddatum (bei einem einzelnen Tag ist das Enddatum der Folgetag).
- `paddy_calendar.update_event`: Termin anhand seiner `uid` aktualisieren.
- `paddy_calendar.delete_event`: Termin anhand seiner `uid` löschen.

## Installation aus dem ZIP

Die Datei `Paddy_Calendar_1.1.zip` enthält die Integration und die Kartenressource für die manuelle Installation. Bei Installationen über Android-Apps muss der Home-Assistant-Konfigurationspfad für die App zugänglich sein.

## Hinweise

Die Integration ist ein Community-Projekt und wird nicht offiziell von Home Assistant geprüft. Wiederholungen, Erinnerungsregeln und Synchronisierung mit externen Kalendern werden nicht angeboten.
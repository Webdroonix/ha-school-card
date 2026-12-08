<img src="images/icon.png" width="96" align="right" alt="ikona">

# 🎓 School Card – karta „Szkoła” dla Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz) [![Release](https://img.shields.io/github/v/release/Webdroonix/ha-school-card)](https://github.com/Webdroonix/ha-school-card/releases) [![Validate](https://github.com/Webdroonix/ha-school-card/actions/workflows/validate.yml/badge.svg)](https://github.com/Webdroonix/ha-school-card/actions/workflows/validate.yml) ![License](https://img.shields.io/github/license/Webdroonix/ha-school-card)

[![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=Webdroonix&repository=ha-school-card&category=plugin)

Plan lekcji, **zastępstwa nałożone na plan**, najbliższy sprawdzian i szczęśliwy numerek – w jednej karcie.
Działa z każdym kalendarzem z planem lekcji: **Librus**, **EduPage**, **Vulcan/eduVulcan**, Google, iCloud…

*A “School” card: timetable from any calendar, substitutions overlaid, next test, lucky number, live countdown.* (English below)

![Karta](images/karta.png)

## Co potrafi
- 📅 plan na dziś (jeśli zostały lekcje) i następne dni, numer lekcji, godziny od–do
- 🔵 bieżąca lekcja podświetlona, z paskiem postępu; „20 min do końca”, „Przerwa do 9:40”, „za 1 h 5 min”
- 🔁 **zastępstwa / odwołane lekcje / zmiany sal** nałożone na plan (np. z integracji [EduPage – zastępstwa](https://github.com/Webdroonix/ha-edupage-zastepstwa))
- 🔤 rozszyfrowuje wpisy w stylu Librusa: `🔴 [Sprawdzian] matematyka` → **Matematyka** + plakietka *Sprawdzian*, `Kowalski Jan (3A Tech-p 2)` → **Jan Kowalski · grupa 2**
- 📝 najbliższy sprawdzian (z sensora terminarza Librusa albo z kalendarza), 🍀 szczęśliwy numerek
- mleczne „szkło”, PL / EN, sama się odświeża (plan co 10 min, odliczanie co 30 s)

## Instalacja
Kliknij przycisk **Open in HACS** powyżej albo w HACS wyszukaj **School Card** → Pobierz → odśwież przeglądarkę.

<details><summary>Zanim karta trafi do domyślnej listy HACS – własne repozytorium</summary>

HACS → ⋮ → *Własne repozytoria* → `https://github.com/Webdroonix/ha-school-card`, kategoria **Dashboard** → Pobierz → odśwież przeglądarkę.
</details>

## Konfiguracja
```yaml
type: custom:school-card
plan_calendar: calendar.plan_lekcji            # wymagane – kalendarz z lekcjami
class_name: 3A                                 # opcjonalnie, do tytułu (title: "" ukrywa tytuł)
substitutions:                                 # sensory z atrybutami `data` i `lekcje` (integracja EduPage – zastępstwa)
  - sensor.zastepstwa_3a_dzis
  - sensor.zastepstwa_3a_nastepny_dzien_szkolny
lucky_number_entity: sensor.librus_szczesliwy_numerek
exams_entity: sensor.librus_terminarz          # atrybut `zdarzenia` (librus_apix) …
# exams_calendar: calendar.terminarz           # … albo kalendarz ze sprawdzianami
group_names: {P: programiści}                  # własne nazwy grup z nawiasu
days: 2                                        # ile dni pokazać
teacher_format: last_first                     # last_first (Nazwisko Imię → Imię Nazwisko) | first_last | as_is
bells: ["8:00", "8:50", "9:40", "10:40"]       # opcjonalnie – godziny dzwonków do numeracji lekcji
show_tiles: true
glass: true
language: pl                                   # pl | en
```

---
## English
A Lovelace card that shows your timetable from **any calendar entity**, highlights the current lesson with a progress bar,
counts down to the next lesson / end of break, overlays substitutions (cancelled lessons, cover teachers, room changes)
from sensors that expose `data` + `lekcje` attributes, and shows the next test and lucky number. Install via HACS:
search for **School Card** or use the **Open in HACS** button above (until it is in the default catalog: add it as a custom
repository, category *Dashboard*). All options are listed above.

## Licencja / License
MIT

# Editor WX — Nowoczesny Edytor Blokowy

Lekki, przeglądarkowy edytor tekstu typu blokowego zbudowany w czystym HTML, CSS i JavaScript (bez narzędzi budujących i zależności npm).

## Funkcje

- **Formatowanie tekstu i bloków:** nagłówki (H1–H3), akapity, listy punktowane i numerowane, cytaty, pogrubienie, kursywa, podkreślenie, przekreślenie, kod w linii, kolory tekstu i wyróżnienia, wyrównanie oraz wcięcia.
- **Menu komponentów (`/`):** szybkie wstawianie bloków po wpisaniu `/` w pustym akapicie lub z paska narzędzi:
  - tabele (3×3), listy zadań (checklista), układ dwukolumnowy, karty informacyjne, sekcje rozwijane, wyróżnione cytaty, bloki kodu, równania matematyczne, ankiety, karty recenzji, obrazy (URL), znacznik daty i godziny, linie poziome.
- **Pływający pasek zaznaczenia:** szybkie formatowanie zaznaczonego tekstu, dodawanie linków i adnotacji Ruby (furigana).
- **Przeciąganie bloków (Drag & Drop):** zmiana kolejności bloków za pomocą uchwytu po lewej stronie.
- **Obsługa Markdown:** skróty podczas pisania (`#`, `##`, `###`, `>`, `-`, `1.`), automatyczna konwersja wklejanego kodu Markdown, modal importu Markdown oraz eksport do `.md`.
- **Tryb kodu źródłowego (HTML) i eksport:** podgląd/edycja surowego HTML, podgląd w nowej karcie z możliwością druku/PDF oraz zapis gotowego pliku `.html`.
- **Zapis lokalny (`localStorage`):**
  - automatyczny zapis bieżącej treści i ustawień (motyw, czcionka, rozmiar, wzór tła, język),
  - panel **Zapisane lokalnie dokumenty** z możliwością zapisywania wielu nazwanych wersji, wczytywania, nadpisywania i usuwania.
- **Personalizacja widoku:** motyw jasny/ciemny, wybór czcionki (Inter, Merriweather, Playfair Display, JetBrains Mono) i jej rozmiaru, wzory tła edytora (gładkie, kratka, kropki, linie, siatka techniczna, ukośne paski) oraz wypełnienie karty przeglądarki.
- **Dodatkowe narzędzia:** Znajdź i zamień (`Ctrl+F`), tryb tylko do odczytu, dyktowanie głosowe (Web Speech API), przełącznik języka i kierunku tekstu (`PL/EN LTR`, `AR RTL`), licznik słów i znaków.

## Struktura projektu

```text
.
├── index.html   # Struktura aplikacji, pasek narzędzi, modale i powierzchnia edytora
├── style.css    # Style interfejsu, motyw jasny/ciemny, wzory tła i bloki
├── app.js       # Logika edytora, obsługa bloków, Markdown, zapis lokalny i eksport
└── README.md    # Dokumentacja projektu
```

## Uruchomienie

Projekt nie wymaga instalacji ani serwera budującego. Otwórz plik `index.html` bezpośrednio w nowoczesnej przeglądarce internetowej.

> Do ładowania czcionek (Google Fonts) oraz ikon (Lucide) wymagane jest połączenie z internetem.

## Skróty klawiszowe

| Skrót                  | Działanie                             |
| ---------------------- | ------------------------------------- |
| `/`                    | Otwórz menu wstawiania bloków         |
| `#` + `Spacja`         | Nagłówek 1 (`##` → H2, `###` → H3)    |
| `-` lub `*` + `Spacja` | Lista punktowana                      |
| `1.` + `Spacja`        | Lista numerowana                      |
| `>` + `Spacja`         | Cytat blokowy                         |
| `Ctrl + B / I / U`     | Pogrubienie / Kursywa / Podkreślenie  |
| `Ctrl + F`             | Znajdź i zamień                       |
| `Tab` / `Shift + Tab`  | Zwiększ / zmniejsz wcięcie            |
| `Esc`                  | Zamknij aktywne menu lub okno modalne |

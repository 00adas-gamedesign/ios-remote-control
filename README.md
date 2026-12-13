# iOS Remote Control

Projekt aplikacji, która ma pozwolić korzystać z komputera z poziomu iPhone’a — tak, jakby użytkownik siedział przed jego ekranem. Interfejs będzie na razie aplikacją webową otwieraną w przeglądarce na iPhonie, a obraz pulpitu komputera ma być przesyłany na żywo.

## Cel projektu

Chcę stworzyć wygodny sposób na zdalne obsługiwanie całego komputera przez telefon: podgląd ekranu na żywo, sterowanie kursorem i klawiaturą oraz dostęp do zwykłych aplikacji i elementów systemu. iPhone ma być panelem sterowania i ekranem podglądu, a komputer — urządzeniem wykonującym działania.

## Jak ma działać

1. Użytkownik uruchamia usługę towarzyszącą na komputerze i otwiera webowy interfejs na iPhonie.
2. Urządzenia nawiązują bezpieczne połączenie po sparowaniu.
3. Ekran komputera jest przesyłany do iPhone’a jako płynny podgląd na żywo.
4. Dotyk, gesty oraz tekst wpisywany na iPhonie są przekazywane do komputera jako działania użytkownika.

```mermaid
flowchart LR
    I[iPhone<br/>przeglądarka i panel sterowania] <-->|obraz na żywo<br/>gesty i polecenia| C[Usługa na komputerze]
    C <--> OS[System operacyjny i aplikacje]
```

## Założenia funkcjonalne

- **Podgląd na żywo** pulpitu komputera na ekranie iPhone’a.
- **Sterowanie dotykowe** kursorem, kliknięciami, przewijaniem i przeciąganiem.
- **Wprowadzanie tekstu** z klawiatury iPhone’a.
- **Pełna obsługa komputera** przez dostęp do jego pulpitu i uruchomionych aplikacji, w zakresie dozwolonym przez system.
- **Połączenie przez sieć** z czytelnym statusem połączenia i możliwością jego zakończenia.

To docelowy zakres projektu. Szczegóły takie jak obsługa wielu monitorów, schowka, dźwięku czy połączeń spoza sieci lokalnej będą zależeć od dalszych decyzji i możliwości technicznych.

## Bezpieczeństwo i prywatność

Zdalny dostęp do komputera wymaga kontroli nad tym, kto może się połączyć. Projekt powinien uwzględniać parowanie urządzeń, uwierzytelnianie, szyfrowanie transmisji oraz widoczne wskazanie aktywnej sesji. Użytkownik powinien móc w każdej chwili zakończyć połączenie. Szczegóły zabezpieczeń zostaną określone podczas projektowania i implementacji.

## Stan projektu

Repozytorium opisuje obecnie koncepcję produktu. Implementacja aplikacji i instrukcja uruchomienia nie są jeszcze dostępne. W miarę postępu prac README zostanie uzupełnione o wybrany stos technologiczny, wymagania, konfigurację i konkretne kroki uruchomienia.

## Kierunek pierwszej wersji

Pierwszy działający prototyp powinien potwierdzić podstawowy przepływ: nawiązanie połączenia iPhone–komputer, podgląd ekranu oraz sterowanie kursorem i wpisywanie tekstu. Następnie można rozwijać jakość transmisji, ergonomię interfejsu mobilnego i dodatkowe funkcje.


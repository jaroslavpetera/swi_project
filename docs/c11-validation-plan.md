# C11 — Plán validace (interní protokol týmu)

> Připraveno s AI na pokyn Michala 23. 11. 2026 podle šablony `VALIDATION_PLAN_TEMPLATE_CZ.md`.
> Aktualizováno s AI 30. 11. 2026: verze, readback za běhu, otázka B6 k expiraci, pilot D zkrácen jen na vytvoření rezervace. **Kontrola plánu týmem proběhla** (společně Jarda, Michal a Honza, 30. 11. 2026).
> **Interní dokument — účastník ho nedostane.** Účastník dostává jen [karty](c11-participant-cards.md).
> V C11 vznikají podklady, ne výsledky: všechny kolonky výsledků jsou `NOT RUN` až do C12.
> **Aktualizace 5. 12. 2026:** výsledkové tabulky A–D doplněny po provedení C12; plný záznam je v
> [C12 — Provedení validace](evidence-and-evolution.md#c12--provedení-validace). Plán a kritéria výše se nezměnily.
> Kterou metodu (nebo kombinaci) provedeme v C12, upřesní cvičící.

## Společné informace

| Položka | Údaj |
|---|---|
| Tým / repozitář | Hospoda Devs — https://github.com/jaroslavpetera/swi_project |
| Verze / commit | kandidát **`c11-rc1`** = `55e38b0b2dafd736203a492b90d972d1ba65ec12`. Obsahuje `32780a0` (CR-C11-01, worker expirace), opravu readbacku v `scripts/validation-env.mjs` a tento plán. `c09-rc1` (`a3da8be`) se nepoužije: nemá validační prostředí ani worker. **Validační instance poběží z tohoto tagu;** před C12 ověřit `git rev-parse HEAD` a čistý `git status`. Tento řádek byl doplněn v `main` až po vytvoření tagu. |
| Cílová role a skutečný účel | **Obsluha hospody** (číšník / vedoucí směny). Přijímá rezervace telefonicky a zapisuje je za hosta. Hlavní cíl: **host má stůl opravdu zajištěný** (CONFIRMED), ne jen „zapsaný“ (DRAFT). U salonku navíc rozhoduje o schválení. Host sám systém nepoužívá (R-7, bez přihlášení). |
| Podporované rozhraní a dokumentace | Webové UI `public/` (sekce **Rezervace**, **Objednávky a účet**, **Hosté a stoly**). Běžná dokumentace = texty v UI (např. „Potvrďte v přehledu nejpozději 30 minut před návštěvou.“) a odstavec o používání v README (sekce Setup, „Na `http://localhost:3000` běží…“). Účastník README dostane jen na požádání; zapíše se jako použití dokumentace, ne jako pomoc týmu. |
| Prostředí, data, přístupy, reset | `npm run validation:env` → oddělený PostgreSQL (`.local/validation`, port 55433), **vždy nová** DB `validation`, migrace, menu a data z [`prisma/validation-seed.ts`](../prisma/validation-seed.ts); aplikace na `http://localhost:3001`. Bez účtů a hesel (R-7). **Reset = Ctrl+C a znovu `npm run validation:env`** — před každým účastníkem a mezi metodami, nikdy během úlohy. Kontrola před C12: `node scripts/validation-env.mjs --smoke` (ověří data, aplikaci a readback při běžící aplikaci; spouští se, když `validation:env` neběží. Původní smoke bez readbacku prošel 23. 11. a 29. 11. 2026, rozšířený 30. 11. 2026 na Windows 11, Node 24.21.0: 4 stoly, 3 rezervace CONFIRMED, `readbackWhileRunning: true`, exit 0). |
| Výchozí data | Hosté: Petr Malý, Jana Dvořáková, Tomáš Beneš, Eva Králová (Kovo Ostrava s.r.o.), Lucie Horáková. Stoly: Stůl 1 · u okna (2), Stůl 2 (4), Stůl 3 (6), Salonek (14, vyžaduje schválení). Rezervace: `c11-seed-01` Stůl 2 / Dvořáková / pá 15. 1. 2027 18:00–20:00 CONFIRMED; `c11-seed-02` Stůl 1 / Beneš / so 16. 1. 2027 19:00–21:00 CONFIRMED; `c11-seed-03` Stůl 3 / Horáková / právě probíhá (−30 min … +90 min od resetu) CONFIRMED. |
| Nezávislé ověření stavu | `npm run validation:readback` **v druhém terminálu, když `validation:env` běží** (na stejném počítači, účastník výpis nevidí). Připojí se k běžící DB, nic nespouští, nezastavuje ani neresetuje, takže jde opakovat po každém kroku. Bez běžícího prostředí skončí hláškou a exit 1. Čte přímo z DB, mimo UI: stůl, kapacita, host, **stav**, čas v Europe/Prague, čas poslední změny a objednávky. Hláška v UI ani HTTP 201 nejsou důkaz dokončení — rozhoduje readback. |
| Proxy účastník a limity | Student z jiného týmu jako zástupce obsluhy. Nezná provoz hospody ani telefonování s hosty, zato zná podobné webové systémy. Závěry platí pro tohoto účastníka v laboratoři, **ne pro všechny číšníky**. |
| Známé vlastnosti produktu, které nesmíme vydávat za chybu účastníka | Rezervace nejde upravit — změna času = zrušit a vytvořit novou. Systém nezná počet osob, kapacita stolu je jen informace. Potvrdit lze nejpozději 30 min před začátkem (BR-04). Objednávat lze jen během potvrzené návštěvy (BR-07). Nerozhodnutou žádost o schválení systém po termínu (30 min před začátkem) sám uloží jako EXPIRED („Vypršená“), běžně do 60 s (BR-06, CR-C11-01). |

**Obecná pravidla nápovědy (všechny metody):**

- **Úroveň 0** — opakovat text karty.
- **Úroveň 1** — obecné: „Co byste udělali v podobném systému?“
- **Úroveň 2** — ukázat sekci obrazovky.
- **Úroveň 3** — pojmenovat konkrétní tlačítko.

Úrovně 2–3 se zapisují jako **pomoc** a úloha se pak nepočítá jako „bez pomoci“. Po 10 minutách bez
postupu se moderátor zeptá, zda chce účastník pokračovat; když ne, zapíše se „vzdáno“.

## A — Pozorované uživatelské úlohy

- **Validační otázka:** Dokáže obsluha, která systém nezná, bez technické nápovědy zajistit stůl tak, aby
  byl skutečně závazný (CONFIRMED), a zrušit existující rezervaci? A ví správně, kdy je hotovo?
- **Karta účastníka A1:** [Karta A1](c11-participant-cards.md#karta-a1) — Petr Malý, pá 15. 1. 2027
  18:00–20:00, 4 osoby.
- **Karta účastníka A2 (nezávislá na A1):** [Karta A2](c11-participant-cards.md#karta-a2) — zrušit návštěvu
  Tomáše Beneše v so 16. 1. 2027.
- **Počáteční stav:** po resetu.
  - A1: Stůl 2 (4 místa) je v termínu obsazený (`c11-seed-01`), Stůl 3 (6) volný, Stůl 1 má jen 2 místa.
    Úloha tak zkouší i výběr stolu a ověření dostupnosti.
  - A2: `c11-seed-02` je CONFIRMED. Úlohy na sobě nezávisí; A2 nepracuje se Stolem 2 ani 3.
- **Co zaznamenáme (formulář níže):**
  - čas od přečtení karty do „hotovo“;
  - pořadí akcí: sekce, výběr stolu, „Je tu volno?“, vytvoření, **Potvrdit**;
  - chyby a hlášky (např. kolize 409);
  - zaváhání, úroveň pomoci;
  - **doslovná slova**, kterými účastník řekne, že je hotovo, a co podle něj znamená stav, který vidí.
- **Předem daný úspěch:**
  - **A1:** podle readbacku existuje pro Petra Malého v pá 15. 1. 2027 18:00–20:00 rezervace
    **CONFIRMED** na stole s kapacitou ≥ 4. Druhá rezervace na stejný stůl a čas nevznikla. Účastník
    hotovo oznámí až po potvrzení. **Neúspěch:** rezervace jen DRAFT, stůl s kapacitou < 4, nebo „hotovo“ bez potvrzení.
  - **A2:** `c11-seed-02` je **CANCELLED** a Stůl 1 je pro so 16. 1. 19:00–21:00 podle „Je tu volno?“ volný.
  - Obě bez nápovědy úrovně 2–3. Čas je doplňková metrika, ne kritérium.
- **Nezávislý oracle / readback:** po „hotovo“ `npm run validation:readback`. Porovnáme řádek
  hosta, stůl, kapacitu, čas a stav s kritériem. Doplňkově `GET /resources/:id/availability`. Účastník
  readback nevidí.
- **Co metoda neprokáže:**
  - typickou úspěšnost skutečných číšníků;
  - příčinu zaváhání (to dá rozhovor B);
  - chování při stresu a hluku provozu;
  - nic o souběhu dvou obsluh.

| Úloha | Čas / pozorované akce | Nápověda | Co si účastník myslí | Skutečný readback | Interpretace |
|---|---|---|---|---|---|
| A1 | provedeno 5. 12. 2026 (P1) | žádná | „mám to“ | Petr Malý, Stůl 3, CONFIRMED | splněno — [C12](evidence-and-evolution.md#c12--provedení-validace) |
| A2 | provedeno 5. 12. 2026 (P1), počáteční hledání rezervace | žádná | „mám to“ | `c11-seed-02` CANCELLED, Stůl 1 volný | splněno — [C12](evidence-and-evolution.md#c12--provedení-validace) |

## B — Strukturovaný rozhovor a použití

- **Validační otázka:** Co pro obsluhu znamená „rezervace je hotová“? Odpovídá tomu, jak systém
  rozlišuje stavy **Rozpracovaná → Potvrzená** a **Čeká na schválení**?
- **Nevodící otevřené otázky (pět):**
  1. „Popište, jak u vás nebo v podobném podniku probíhá přijetí rezervace po telefonu.“
  2. „Podle čeho poznáte, že má host stůl opravdu jistý?“
  3. „Co potřebujete vidět o rezervaci, když host přijde ke dveřím?“
  4. „Co by se podle vás mělo stát, když rezervaci musí ještě někdo jiný odsouhlasit?“
  5. „Když host volá, že přijde jindy nebo vůbec, co od systému čekáte?“
- **Navazující sonda s produktem:** [Karta B](c11-participant-cards.md#karta-b--sonda-s-produktem-předává-se-až-po-rozhovoru)
  — Jana Dvořáková, čt 21. 1. 2027 17:00–19:00, 2 osoby. „Řekněte, kdy podle vás bylo hotovo.“
  **Potvrzení předem neprozrazovat.** Sonda se předá až po všech pěti otázkách, aby rozhovor neovlivnila.
- **Doplňková otázka B6 (až po sondě a jejím readbacku, aby je neovlivnila):** „Host požádal o salonek, ale
  nikdo o žádosti včas nerozhodl. Co byste v systému čekali, že uvidíte, a kdy?“
  - Zjišťuje, jestli očekávání obsluhy odpovídá automatické expiraci se zpožděním do 60 s (otevřená nejistota
    [CR-C11-01](intent-and-change.md#cr-c11-01--controlled-change-card-aktivní-expirace-varianta-c)).
    Moderátor předem neřekne „vypršená“, „60 sekund“ ani „automaticky“.
  - Pokud se B v C12 neprovádí, položí se na úplném konci zvolené metody, po posledním readbacku.
  - Zapíše se jen očekávání, ne PASS/FAIL. Jestli systém expiruje správně, dokládají testy V-05.11.
- **Způsob záznamu:**
  - Ke každé otázce 1–2 **doslovné výroky** (v uvozovkách) a jedna věta „z toho plyne očekávání: …“.
  - Pozorování ze sondy se zapisuje zvlášť.
  - Názory nepřevádíme na PASS/FAIL. Neptáme se sugestivně (např. „Matl vás nápis Rozpracovaná?“),
    ale „Co pro vás znamená stav, který teď vidíte?“.
  - Zapisuje druhý člen týmu, moderátor jen klade otázky.
- **Jak zvlášť zkontrolujeme tvrzení o dokončení:** když účastník řekne „hotovo“, provedeme
  readback. Rozpor zapíšeme jako **rozpor očekávání × produkt**, ne jako chybu účastníka. Příklad:
  účastník tvrdí „hotovo“, ale rezervace je DRAFT.
- **Co metoda neprokáže:**
  - technickou správnost systému;
  - rozšíření názoru mezi obsluhou (jeden účastník);
  - že by navržená úprava problém skutečně odstranila;
  - že zpoždění do 60 s v provozu vyhovuje (B6 zjišťuje očekávání, účastník expiraci nepozoruje).

| Otázka / sonda | Doslovný výrok | Plynoucí očekávání | Readback (jen sonda) |
|---|---|---|---|
| B1–B5 | nekladeny (C12 provedlo jen sondu a B6) | — | — |
| Sonda | „mám to“ | hotovo = potvrzeno | Dvořáková, Stůl 1, CONFIRMED — [C12](evidence-and-evolution.md#c12--provedení-validace) |
| B6 (po sondě) | P1: neví | žádné vyhraněné | — |

## C — Scénářové akceptační posouzení

| Scénář / uživatelský význam | Předem dané akceptační podmínky | Karta pro účastníka / námitky | Jak ověříme reálný výsledek |
|---|---|---|---|
| **C1: Zajistit stůl pro skupinu.** Host chce mít jistotu, že pro 4 lidi bude stůl. | (1) Existuje **CONFIRMED** rezervace Petra Malého v so 23. 1. 2027 19:00–21:00 na stole s kapacitou ≥ 4. (2) Účastník v UI pozná, že je potvrzená (štítek **Potvrzená**). (3) Žádná jiná CONFIRMED rezervace se na stejném stole v čase nepřekrývá (BR-02). | [Karta C1](c11-participant-cards.md#karta-c1). Otázky po provedení: „Je to výsledek, který byste pro hosta považovali za hotový?“, „Chybí vám nějaká informace, např. počet osob nebo poznámka?“, „Který krok vám nebyl jasný?“ | `npm run validation:readback` — řádek hosta, stůl, kapacita, stav, čas. **Tento scénář se v C12 provede na běžícím systému.** |
| **C2: Zrušit a uvolnit stůl.** Jiný host má mít šanci stůl dostat. | (1) `c11-seed-01` je **CANCELLED**. (2) „Je tu volno?“ pro Stůl 2, pá 15. 1. 2027 18:00–20:00 hlásí volno. (3) Zrušená rezervace v přehledu zůstává viditelná se stavem **Zrušená** (dohledatelnost). | [Karta C2](c11-participant-cards.md#karta-c2). Otázky: „Odpovídá výsledek tomu, co byste po zrušení čekali?“, „Potřebujete něco vědět o tom, kdo a kdy rušil?“ | readback (stav `c11-seed-01`) + `GET /resources/:id/availability?start=2027-01-15T17:00:00Z&end=2027-01-15T19:00:00Z` → `available: true`. |

- **Jak účastník posoudí vhodnost:** u každého scénáře odpoví na tři otázky z tabulky.
  - Zapíšeme **souhlas / námitku / nezodpovězený předpoklad** zvlášť od toho, zda scénář technicky prošel.
  - Námitka typu „chybí mi počet osob“ je validační zjištění, ne neúspěch scénáře. Systém počet osob
    vědomě neeviduje (rozsah v0.2).
- **Co metoda neprokáže:**
  - formální převzetí zákazníkem (proxy student není provozovatel hospody);
  - pokrytí dalších scénářů (schválení, objednávky);
  - jedna zkouška nepokrývá hraniční časy (BR-04) ani souběh.

| Scénář | Provedení (actual) | Readback | Souhlas / námitka / předpoklad |
|---|---|---|---|
| C1 | provedeno 5. 12. 2026 (P1), bez nápovědy | Petr Malý, Stůl 2 (kap. 4), CONFIRMED, bez překryvu | štítek **Potvrzená** viděl — [C12](evidence-and-evolution.md#c12--provedení-validace) |
| C2 | provedeno 5. 12. 2026 (P1), bez nápovědy | `c11-seed-01` CANCELLED, Stůl 2 volný (API) | **námitka:** chybí zobrazení rezervací všech stolů; zrušenou rezervaci v přehledu viděl — [C12](evidence-and-evolution.md#c12--provedení-validace) |

## D — Krátký pilot: vytvoření rezervace

- **Validační otázka:** Dokáže obsluha podle telefonátu vytvořit rezervaci salonku a dovést ji aspoň do stavu
  **Čeká na schválení**? A ví, v jakém stavu rezervace zůstala?
- **Karta účastníka:** [Karta D](c11-participant-cards.md#karta-d--rezervace-salonku) — Eva Králová
  (Kovo Ostrava), pá 22. 1. 2027 17:00–21:00, 12 osob, salonek. Je to celé zadání, moderátor už žádné
  další kroky nepřidává.
- **Počáteční podmínky, délka, dokumentace:** reset před pilotem; salonek je v termínu volný. Orientačně
  10 min. Účastník má UI a jeho texty, README na požádání.
- **Co pozorujeme:**
  - výběr hosta, salonku, data a času;
  - zda po vytvoření (stav **Rozpracovaná**) pokračuje přes **Potvrdit**, nebo skončí dřív;
  - zda si všimne stavu **Čeká na schválení** a jak ho vlastními slovy vysvětlí;
  - zaváhání, chyby, úroveň pomoci a kdy řekne „hotovo“.
- **Předem daný úspěch (readback po „hotovo“):** existuje **právě jedna** aktivní rezervace (mimo CANCELLED,
  REJECTED a EXPIRED) Kovo / Salonek / 22. 1. 2027 17:00–21:00 ve stavu **PENDING_APPROVAL**, bez nápovědy
  úrovně 2–3. Schválení není součástí úlohy. Pokud účastník žádost sám schválí, je **CONFIRMED** také úspěch
  a zapíše se to jako pozorování. **Neúspěch:** rezervace jen DRAFT, jiný stůl nebo čas, duplicitní aktivní
  rezervace. Pokud účastník považuje PENDING_APPROVAL za konečné potvrzení, zapíše se to jako
  **rozpor očekávání × produkt**, ne jako technický neúspěch.
- **Dvě otázky pro debrief (po readbacku):** „Kde jste si při vytváření rezervace museli něco domyslet?“ —
  „Co byste teď řekli paní Králové o její rezervaci?“
- **Co pilot neprokáže:**
  - souvislou směnu: schvalování jako samostatnou úlohu, změnu termínu, objednávky ani placení;
  - provoz více obsluh najednou (souběh ověřují testy V-04R, ne pilot);
  - dlouhodobou spolehlivost, výkon a skutečný tlak provozu;
  - že se termín schválení (30 min) projeví u žádosti, protože rezervace je až v lednu 2027
    (očekávání obsluhy zjišťuje otázka B6).

| Úloha | Pozorování | Nápověda | Co si účastník myslí | Readback | Interpretace |
|---|---|---|---|---|---|
| D Rezervace salonku | provedeno 5. 12. 2026 (P1), žádost sám schválil | žádná | „mám to“ | Salonek / Kovo, CONFIRMED, jediná aktivní | úspěch (CONFIRMED povolen) — [C12](evidence-and-evolution.md#c12--provedení-validace) |
| Debrief | nekladen | — | — | — | — |

## Před C12

- [x] Každá metoda odpovídá skutečné existující aplikaci. Úlohy používají jen existující funkce:
  vytvořit, potvrdit, zrušit, dostupnost. Schválení v pilotu D je možné, ale nevyžaduje se.
- [x] Účastnické podklady neobsahují skrytý správný postup ani oracle. Karty jsou v samostatném
  souboru a nezmiňují tlačítka **Potvrdit** ani **Schválit**.
- [x] Interní očekávání jsou stanovena předem; při tvrzeném dokončení máme readback
  (`npm run validation:readback`). Chyba nalezená 30. 11. 2026 (readback padal, když `validation:env`
  běželo) je opravená. Technicky ověřeno přes API ve stavech původního čtyřkrokového pilotu D, včetně objednávky
  PAID; readback pokaždé exit 0 a aplikace běžela dál. Nejde o výsledek validace s účastníkem.
- [x] Aplikaci a data lze bezpečně připravit: `npm run validation:env`, rozšířená kontrola `--smoke`
  30. 11. 2026 prošla (Windows). Vývojová DB ani testy se nepoužívají.
- [x] Jsou uvedeny limity všech čtyř metod a účastníka.
- [x] Plán je uložen pod identifikovatelnou verzí: tag `c11-rc1` (`55e38b0`), CI zelená.
- [x] **Skutečné výsledky jsou prázdné (`NOT RUN`).**
- [x] Tým plán prošel: společně Jarda, Michal a Honza, 30. 11. 2026, bez dalších připomínek.
  Moderátor a zapisovatel budou dva různí lidé; **jména určit před C12**.

**Metoda/metody, které se opravdu provedou na C12:** upřesní cvičící později.

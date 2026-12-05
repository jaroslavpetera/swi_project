# Závěrečné odevzdání — Hospoda Devs

<!-- Připraveno s AI na pokyn Michala Křižáka 4. 12. 2026 podle šablony SUBMISSION.md z LMS (C12);
     doplněno 5. 12. 2026 (identifikace týmem, čistý checkout a C12 s AI na pokyn Jana Kovařčíka). -->

## 1. Identifikace

- **Projekt / doména:** rezervace stolů v hospodě. Stůl je exkluzivní Resource; k rezervaci se váže objednávka a účet. Rozsah je v [`README.md`](README.md#rozsah).
- **Tým / cvičení:** Hospoda Devs, cvičení Svatopluk Štolfa (**PO 14:15**).
- **Členové:**
  - Jaroslav Petera (**PET0742**)
  - Michal Křižák (**KRI0375**)
  - Jan Kovařčík (**KOV0406**)
- **Repozitář:** https://github.com/jaroslavpetera/swi_project (veřejný)
- **Odevzdaný commit / tag:**
  - Release candidate je **`c11-rc1`** = `55e38b0`.
  - ZIP vzniká příkazem `npm run submission:zip` (`git archive` commitnutého stavu, nic necommitnutého). Přesné ID
    odevzdaného commitu je v **komentáři ZIP souboru** (zapisuje ho `git archive`; zobrazí ho např. `unzip -z`)
    a ve výstupu příkazu spolu se SHA-256. Commit je dostupný ve veřejném repozitáři.
  - Commity po `c11-rc1` nemění kód aplikace, testy ani schéma (`src/`, `tests/`, `prisma/`). Mění dokumentaci a evidenci
    (C12, čistý checkout, tento soubor) a přidávají jen skript pro sestavení ZIPu (`scripts/build-submission.mjs`,
    `npm run submission:zip` v `package.json`).
- **Build, spuštění, testy:** [`README.md` › Setup](README.md#setup)
  - `npm ci`
  - `npm run dev` → `http://localhost:3000`
  - `npm test` (izolovaný PostgreSQL 16.14)
  - `npm run test:frontend`
  - CI: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- **Testovací data a konfigurace:**
  - [`.env.example`](.env.example)
  - menu [`prisma/seed.ts`](prisma/seed.ts)
  - validační data [`prisma/validation-seed.ts`](prisma/validation-seed.ts) přes `npm run validation:env` ([plán C11 › Společné informace](docs/c11-validation-plan.md#společné-informace))
  - testy si zakládají vlastní DB s náhodným heslem; žádná skutečná hesla v repozitáři nejsou

## 2. Stav produktu

| Funkce / pravidlo | Specifikováno | Navrženo | Implementováno | Ověřeno | Důkaz nebo známá mezera |
|---|---|---|---|---|---|
| Create Reservation | ANO — [spec OP-01](docs/specification.md#op-01--create-reservation-req-01), BR-01 | ANO — [activity](docs/diagrams/activity-create-and-availability.md), [SD-1](docs/diagrams/sequence-diagrams.md#sd-1--op-01-create-reservation-req-01) | ANO — `POST /reservations` v `src/http/app.ts`, `ReservationService.createReservation` | ANO — `tests/spec/op01-op02.test.ts` (V-01.*, včetně V-01.6/7 časová zóna po C06 F2) | — |
| Check Availability | ANO — [OP-02](docs/specification.md#op-02--check-availability-req-02) | ANO — [activity](docs/diagrams/activity-create-and-availability.md#op-02--check-availability), [SD-2](docs/diagrams/sequence-diagrams.md#sd-2--op-02-check-availability-req-02) | ANO — `GET /resources/:id/availability`, `src/services/availabilityService.ts` | ANO — `op01-op02.test.ts` V-02.1–7, `c02-completion.test.ts` V-02.8/9 | výsledek je snímek, ne držení místa (spec OP-02) |
| Confirm Reservation | ANO — [OP-03](docs/specification.md#op-03--confirm-reservation-req-03-req-04), REQ-03/04 | ANO — ADR-03, H1/H2, [C05 DD](docs/architecture-and-decisions.md#c05-detailed-design) | ANO — `ReservationService.confirmReservation` + `LifecyclePolicy` | ANO — viz oddíl 3 | **deklarovaná dokončená funkce** |
| Cancel Reservation | ANO — [OP-04](docs/specification.md#op-04--cancel-reservation-req-05), BR-03 | ANO — [activity Cancel](docs/diagrams/activity-confirm-cancel.md), stavový diagram | ANO — `POST /reservations/:id/cancel`, `cancelReservation` | ANO — `c02-completion.test.ts` V-04.3, `reservationService.test.ts`, C11 C2 (plán) | tlačítko **Zrušit** v UI se řídí hodinami prohlížeče; server pravidlo vynucuje sám ([C09 omezení](docs/evidence-and-evolution.md#reprodukce-na-čistém-checkoutu)) |
| Approval workflow (C02 v0.2) | ANO — [OP-05](docs/specification.md#op-05--approve--reject-req-06-v02), BR-05/06 | ANO — [stavový diagram v0.2](docs/diagrams/state-diagram.md#v02--s-workflow-schvalování-approve--reject--expire), ADR-04, DD | ANO — `approveReservation`, `rejectReservation`; aktivní expirace `src/services/approvalExpiryWorker.ts` (CR-C11-01) | ANO — V-05.5–11, `approvalExpiry*.test.ts`, `c11-approval-expiry.test.ts` | EXPIRED se ukládá běžně do 60 s po termínu; Approve po termínu server odmítne hned ([CR-C11-01](docs/intent-and-change.md#cr-c11-01--controlled-change-card-aktivní-expirace-varianta-c)) |
| BR-02 exkluzivní stůl, invariant při souběhu | ANO — [BR-02](docs/specification.md#br-02--exclusive-resource), REQ-04 | ANO — [ADR-03](docs/architecture-and-decisions.md#f-adr-03--kde-se-rozhoduje-alokace-br-02-při-souběhu), [SD-4](docs/diagrams/sequence-diagrams.md#sd-4--business-rule--invariant-br-02-při-souběhu-req-04) | ANO — `inResourceTransaction` (zámek řádku Resource) | ANO — `concurrency.test.ts` V-04R.*, `postgres/lock-mechanism.test.ts`, 10× zátěž | ruční SQL pravidlo obchází — přijaté riziko R-02 |
| Rozšíření: objednávky a účet (OP-06, BR-07/08) | ANO — [OP-06](docs/specification.md#op-06--ordering-and-tab-req-07-req-08) | ANO — [activity](docs/diagrams/activity-place-order.md) | ANO — `src/services/orderService.ts` | ANO — `tests/spec/op06-orders.test.ts`, `tests/domain/ordering.test.ts` | skutečné platby nejsou v rozsahu (jen stav „zaplaceno“) |

## 3. Deklarovaná dokončená funkcionalita

- **Vybraná funkce: Confirm Reservation (OP-03).** Zahrnuje alokaci podle BR-02 při souběhu a větev schválení BR-05 → OP-05.
  Je to stejná linie jako C03 → C05 → technické review C07: *REQ-04 + BR-02 → ADR-03 → Reservation Lifecycle → testy*.
- **Uživatelský cíl:** obsluha potvrdí rozpracovanou rezervaci a host má stůl závazně zajištěný (CONFIRMED). Na jednom stole
  přitom nikdy nevzniknou dvě překrývající se potvrzené rezervace, ani když potvrzují dva lidé najednou. U stolu se schválením
  se rezervace převede na žádost (PENDING_APPROVAL).
- **Scénáře:**
  - hlavní: OP-03 *Main scenario*;
  - alternativní a chybové: překryv → 409, po cutoff BR-04 → 410 + CANCELLED, stav ≠ DRAFT → 409, souběžný poražený → 409,
    routing BR-05 → 202;
  - příklady V-03.*, V-04R.1–8, DD-T1–T8.

| Artefakt / tvrzení | Cesta + lokátor |
|---|---|
| Požadavky, scénáře, akceptační podmínky | [`docs/specification.md`](docs/specification.md): **OP-03** (REQ-03, REQ-04), BR-01, BR-02, BR-04, BR-05; *Common HTTP and concurrency outcomes*; [`c02-requirement-review.md`](docs/c02-requirement-review.md) |
| Use case, activity, stavy; pravidla | [`use-case.md`](docs/diagrams/use-case.md) v0.2; [`activity-confirm-cancel.md`](docs/diagrams/activity-confirm-cancel.md) „Confirm Reservation (OP-03) — v0.2 update“; [`state-diagram.md`](docs/diagrams/state-diagram.md) v0.2; spec *State table and views* |
| Architektura (vlastnictví, rozhraní, statický/runtime pohled), ADR | [`architecture-and-decisions.md`](docs/architecture-and-decisions.md): AS-IS **A1–A8** (historický stav), B drivery, D, **E1–E3**, **F (ADR-03)**, G1–G4, J (AS-IS → TO-BE), L2 architektonické pravidlo; ADR-04 |
| Návrhová sekvence a třídní diagram | tamtéž **H1** (sekvence Confirm) a **H2** (třídní); [`sequence-diagrams.md`](docs/diagrams/sequence-diagrams.md) SD-3, SD-4 |
| Detailní návrh (jednotka, kontrakt, logika, větve) | [C05 Detailed Design](docs/architecture-and-decisions.md#c05-detailed-design): *Selected architecture unit*, *Key interface(s) / contract(s)* (`LifecyclePolicy`, `ReservationTx`, `Clock`), *Detailed sequence*, *Algorithm / decision logic* |
| Implementace a perzistentní stav | `src/services/reservationService.ts` › `confirmReservation`, `decide`, `apply`, `allocate`; `src/domain/lifecyclePolicy.ts` › `decideConfirm`, `decideAllocation`; `src/repositories/reservationRepository.ts` › `inResourceTransaction` (`UPDATE "Resource" … WHERE id = $1`), `transition`; `src/http/app.ts` › `POST /reservations/:id/confirm`, `errorMiddleware`; `prisma/schema.prisma` › `Reservation` |
| Verifikační případy (pozitivní + negativní / hraniční) | `tests/services/reservationLifecycle.unit.test.ts` (DD-T1–T8); `tests/domain/lifecyclePolicy.test.ts`; `tests/spec/c02-completion.test.ts` V-03.3 (hranice cutoff); `tests/services/concurrency.test.ts` V-04R.*; `tests/postgres/lock-mechanism.test.ts` (bez zámku 2× CONFIRMED, se zámkem 1×); `tests/architecture/lifecycle-ownership.test.ts`; `tests/spec/c08-baseline.test.ts` TC-C08-01/02 |
| Provedené výsledky / oracle / verze | finální běh: [`final-postgres-tests.json`](docs/evidence/final-postgres-tests.json) (`54c6f30`, 175 prošlo, 2 přeskočené, 0 selhalo); RC: [`c11-review-fixes-postgres-tests.json`](docs/evidence/c11-review-fixes-postgres-tests.json); CI: [`ci-runs.json`](docs/evidence/ci-runs.json) (9/9 success); [C05 evidence](docs/evidence-and-evolution.md#c05-dd-verification-evidence) (mutace M1–M5 zachyceny); 10× zátěž [`c07-postgres-verification.json`](docs/evidence/c07-postgres-verification.json) |
| Související nálezy, změny, provoz, validace | [C06 F1/F2](docs/evidence-and-evolution.md#c06-internal-evidence-assessment); [C07 rizika](docs/evidence-and-evolution.md#c07-risk-assessment) R-02, R-05; [C08 CR-C08-01](docs/intent-and-change.md#c08--cr-c08-01--controlled-change-card); [C10 S1/S2](docs/evidence-and-evolution.md#c10--provozní-situace-a-logy); [C12](docs/evidence-and-evolution.md#c12--provedení-validace) úloha A1 |

- **Známá omezení / neověřená tvrzení:**
  - BR-02 obchází ruční zápis SQL do DB (R-02, ADR-03 — přijato).
  - Výkon je ověřen jen lokálně (p95 145–239 ms při 50 souběžných, limit 500 ms), ne v produkčním nasazení.
  - Validace C12 (5. 12. 2026, P1): A1 i C1 skončily **CONFIRMED** na vhodném stole, bez nápovědy, ověřeno readbackem
    stavu. Jde ale o jednoho proxy účastníka a záznam průběhu je stručný.

## 4. Index existujících výstupů

| Zadání | Kde je výstup, verze / evidence / mezera |
|---|---|
| C01 — Project Frame, review, spike, walking skeleton | [`intent-and-change.md`](docs/intent-and-change.md) (frame, future pressure Q); [`evidence-and-evolution.md`](docs/evidence-and-evolution.md) § *C01 Engineering Spike*, *C01 change + review loop* (PR #5); `tests/spike/persistence.spike.test.ts`; [README › CP1 walking skeleton](README.md#cp1-walking-skeleton); zadání v `docs/archive/c01/` |
| C02 — Specifikace v0.1/v0.2, změna schvalování, ověření | [`specification.md`](docs/specification.md) (v0.2, schváleno 26. 10. 2026); diagramy `docs/diagrams/`; [`c02-completion-evidence.md`](docs/c02-completion-evidence.md); [`c02-requirement-review.md`](docs/c02-requirement-review.md); [`c02-completion-impact.md`](docs/c02-completion-impact.md); `docs/evidence/c02-*.json`. **Mezera:** původní pořadí analýzy (přiznáno v [bodu 10](docs/c02-completion-evidence.md#bod-10--původní-pořadí-analýzy)) |
| C03–C04 — AS-IS, architektura, rozhodnutí, návrh, implementace | [`architecture-and-decisions.md`](docs/architecture-and-decisions.md) § C03 Part A, C03 — Architecture, ADR-03/04, Review A9/HC3; [`c03-technical-completion.md`](docs/c03-technical-completion.md); tag `c03-architecture`; `docs/evidence/c03-*.json`. C04 Quality & Measurement se nevyžaduje; měření je v C03/C07 (`scripts/postgres-load.ts`) |
| C05 — DD, odvozené testy, běh, konzistence DD a kódu | [C05 Detailed Design](docs/architecture-and-decisions.md#c05-detailed-design); [C05 DD Verification Evidence](docs/evidence-and-evolution.md#c05-dd-verification-evidence); tag `c05-detailed-design`; [`tasks-cv5.md`](docs/tasks-cv5.md) |
| C06 — hodnocení jiného týmu, přijaté nálezy, dispozice | **Naše hodnocení jiného týmu:** [`SWI-LAB_review_L06.md`](docs/SWI-LAB_review_L06.md) — tým SWI-LAB (https://github.com/thspowered/SWI-LAB), baseline `db9c523`, 26. 10. 2026; tři ověřené nálezy (časová zóna, hranice OP-01 doložená přežívající mutací, rozpor REQ-16 ↔ OP-04). Že je hodnocený tým dostal, dokládá jejich [PR #9](https://github.com/thspowered/SWI-LAB/pull/9): F-01, F-02 a F-03 tam reprodukují a dispozicují (F-01/F-02 ACCEPT a opraveno, F-03 DEFER). Soubor byl do našeho repozitáře přidán až 5. 12. 2026. **Přijaté hodnocení:** [`SWI_C06_Assessment_Hospoda_Devs.md`](docs/SWI_C06_Assessment_Hospoda_Devs.md) (baseline `a8f1052`; hodnotící tým v souboru nevyplnil název); dispozice F1–F3 v [C06 Internal Evidence Assessment](docs/evidence-and-evolution.md#c06-internal-evidence-assessment) |
| C07/C08 (CP1) — A technické review, B rizika, C status report | A: [`c08-technical-review.pptx`](docs/c08-technical-review.pptx) + osnova v [`tasks-cv7.md`](docs/tasks-cv7.md); B: [C07 Risk Assessment](docs/evidence-and-evolution.md#c07-risk-assessment) R-01…R-05 + issues; C: původní status report [`c08-project-status.pptx`](docs/c08-project-status.pptx); baseline tag `c07-reporting-baseline` |
| C08 — řízená změna, baseline testy, dopady/varianty, rozhodnutí | [CR-C08-01](docs/intent-and-change.md#c08--cr-c08-01--controlled-change-card); [baseline a TC-C08-01…03](docs/evidence-and-evolution.md#c08-controlled-change--baseline-a-test-cases); tag `c08-before`; `tests/spec/c08-baseline.test.ts`; [`tasks-cv8.md`](docs/tasks-cv8.md) |
| C09 — výsledek změny, review, regrese, CI, čistý checkout, release | [C09 Integration, CI and Release Record](docs/evidence-and-evolution.md#c09--integration-ci-and-release-record); navazující [CR-C11-01](docs/intent-and-change.md#cr-c11-01--controlled-change-card-aktivní-expirace-varianta-c) (varianta C po peer review); tagy `c09-rc1`, `c11-rc1`; CI [`ci-runs.json`](docs/evidence/ci-runs.json); [`tasks-cv9.md`](docs/tasks-cv9.md). čistý checkout `c11-rc1` členem týmu 5. 12. 2026 — PASS ([záznam](docs/evidence-and-evolution.md#reprodukce-na-čistém-checkoutu), [`final-clean-checkout-postgres-tests.json`](docs/evidence/final-clean-checkout-postgres-tests.json), [`final-clean-checkout-frontend.json`](docs/evidence/final-clean-checkout-frontend.json)) |
| C10 — čtyři provozní situace, výsledky, logy | [C10 — Provozní situace a logy](docs/evidence-and-evolution.md#c10--provozní-situace-a-logy); `scripts/c10-operations.mjs`; `docs/evidence/c10-operations-{before,after}.{json,log}`, `c11-operations-expiry.*`; `src/logging.ts` |
| C11 — všechny čtyři plány validace A–D | [`c11-validation-plan.md`](docs/c11-validation-plan.md), [`c11-participant-cards.md`](docs/c11-participant-cards.md); `npm run validation:env` / `validation:readback` |
| C12 — provedená validace, zjištění, závěr | [C12 — Provedení validace](docs/evidence-and-evolution.md#c12--provedení-validace): primárně metoda A (A1, A2), navíc sonda B, C1, C2, D a B6 s jedním účastníkem mimo tým (P1, proxy), `c11-rc1`, 5. 12. 2026. Všech 6 karet bez nápovědy skončilo v očekávaném stavu podle [readbacku](docs/evidence/c12-readback.txt). Zjištění: chybí zobrazení rezervací všech stolů najednou pro rušení (návrh změny, neimplementováno). **Mezery:** jeden člověk v roli moderátora i zapisovatele, bez rozhovoru B1–B5 a debriefů; první pokus ztracen resetem prostředí (přiznáno v záznamu) |

## 5. Závěrečné technické zhodnocení

- **Co lze skutečně dodat a předvést:**
  - Všechny čtyři základní operace, schvalování s aktivní expirací a objednávky s účtem běží nad PostgreSQL 16 přes REST API
    a webové UI pro obsluhu.
  - Důkazy: finální běh 175 testů (2 přeskočené, 0 selhalo), CI 9/9 zelených běhů, frontend test v prohlížeči, C10 provozní
    situace 4× PASS, souběh V-04R a zámek ověřený testem s a bez zámku.
- **Nejdůležitější rozhodnutí a jeho cena:**
  - [ADR-03](docs/architecture-and-decisions.md#f-adr-03--kde-se-rozhoduje-alokace-br-02-při-souběhu): BR-02 rozhoduje
    jediný vlastník (Reservation Lifecycle) pod zámkem řádku Resource, ne exclusion constraint v DB.
  - Výhoda: jedno pravidlo a jedna chyba (409), testovatelné na obou DB a přenositelné.
  - Cena: ruční SQL pravidlo obchází (R-02).
  - Měření (C07, nález F1) ukázalo, že zámek není úzké hrdlo: p95 ≤ 500 ms při 50 souběžných.
- **Co je neúplné nebo neověřené:**
  - C12: jeden proxy účastník, stručný záznam průběhu (jeden člověk v roli moderátora i zapisovatele, bez rozhovoru
    B1–B5 a debriefů). Porozumění stavům ani očekávání u expirace (B6: „neví“) tím doložené nejsou. Návrh filtru
    „Všechny stoly“ zůstává neimplementovaný.
  - Řádek o zastavení procesu na Windows při Ctrl+C není ověřen (test je na Windows přeskočený).
    Prakticky: když se `npm run dev` ukončí jinak než Ctrl+C (zavření terminálu), lokální PostgreSQL zůstane běžet
    a další start selže; řeší se `pg_ctl stop -D .local/postgres`.
  - Po výpadku DB může pod zátěží selhat víc HTTP požadavků, jeden na každé mrtvé spojení v poolu (C11, mimo rozsah).
  - Čistý checkout členem týmu proběhl (PASS), ale na stejném stroji, na kterém vývojář pracuje; nezávislé prostředí
    dokládá jen CI.
  - Z toho plyne: použitelnost pro obsluhu je doložena pro jednoho proxy účastníka, a to hlavně uloženým stavem.
    Hledání rezervace u jiného stolu je slabé místo UI.
- **Rozhodnutí o release:** **READY** pro uvedený rozsah, kandidát `c11-rc1` = `55e38b0`
  ([rozhodnutí](docs/evidence-and-evolution.md#rozhodnutí-o-release-candidate)).
  - Podmínky 1–4 jsou splněné: peer review, code review, zelená CI a čistý checkout členem týmu 5. 12. 2026
    (175 prošlo, 2 přeskočené, 0 selhalo; frontend 9/9).
  - READY se týká technické připravenosti kandidáta. Validace C12 u jednoho proxy účastníka podpořila hlavní cíl
    (všech 6 karet bez nápovědy, včetně Confirm, Cancel a schválení salonku). Ukázala ale slabé hledání rezervací
    napříč stoly; to je kandidát na další změnu, ne blokující vada.

# Review SWI-LAB podle L06 Verification & Evidence

**Repozitář:** SWI-LAB (https://github.com/thspowered/SWI-LAB)
**Baseline:** commit `db9c523` (HEAD `main`), tagy `c02-baseline-v0.2`, `c03-architecture`, `c05-detailed-design`
**Datum:** 2026-10-26
**Podklad:** přednáška *SWI_L06_Verification_and_Evidence_v2* — postup C06 (slide 29): vybrat tvrzení týmu z C02–C05, ke každému dohledat konkrétní důkaz, ohodnotit YES / PARTLY / NO — MISSING / NO — INCONSISTENT / N/A, nejvýš 3 významné nálezy.

Review jsem dělal s pomocí AI asistenta (Claude). Každý nález je technicky ověřený během, mutací nebo citací konkrétního místa v repozitáři. Rozhodnutí o nálezech (přijmout / zamítnout / odložit / bez změny) patří vlastníkům repozitáře.

---

## 1. Prostředí a co bylo skutečně spuštěno

Docker nebyl k dispozici, proto jsem použil dočasné prostředí mimo repozitář:

- Python 3.12.3, závislosti podle `pyproject.toml`
- PostgreSQL **16.2** (vložený binární build z balíčku `pgserver`, stejná major verze jako `postgres:16` v `docker-compose.yml`), port 5433, uživatel/DB `swilab`
- Repozitář nebyl nijak změněn (`git status` čistý)

| Kontrola | Výsledek |
|---|---|
| `pytest` na HEAD | **249 passed**, ale jen se session timezone UTC (`PGTZ=UTC`). Se serverem v `Europe/Prague`: **1 failed, 248 passed** (viz nález 1) |
| `scripts/mutation_check.py` | **32 vložených chyb, 0 přežilo**, tvrzení z C05 sedí |
| Počty testů C05 | 92 unit (`tests/test_transitions.py`) a 49 component (`tests/test_lifecycle_contracts.py`), sedí s evidence |
| `scripts/demo.py` proti běžící aplikaci (uvicorn) | všech pět operací vrací výsledky podle specifikace (201 / 403 / 409, `EXPIRED`, `reason` CONFIRMED vs. PENDING_APPROVAL) |
| 12 vlastních mutací mimo rozsah C05 skriptu | 11 zachyceno, **1 přežila** (viz nález 2) |

### Vlastní mutace (provedené na kopii `src/` + `tests/`)

| # | Mutace | Výsledek | Test, který ji zachytil |
|---|---|---|---|
| A | BR-01 v SQL: `Reservation.starts_at < ends_at` → `<=` | zachycena | `test_availability_interval_boundaries[dotyk zlava]` |
| B | BR-01 v SQL: `Reservation.ends_at > starts_at` → `>=` | zachycena | `test_confirm_allows_adjacent_interval`, `test_availability_interval_boundaries[dotyk sprava]`, testy souběhu |
| C | BR-08 v SQL: `Reservation.starts_at > now` → `>=` | zachycena | `test_liveness_in_the_overlap_query_agrees_with_the_policy` |
| D | BR-04: `valid_until > starts_at` → `>=` | zachycena | `test_certification_boundary`, `test_rule_boundaries_are_strict`, `test_approval_rechecks_certification` |
| E | BR-07: vedoucí smí schválit vlastní žádost | zachycena | `test_supervisor_cannot_decide_own_request` |
| F | REQ-13: PENDING_APPROVAL má přednost před CONFIRMED | zachycena | `test_confirmed_reason_wins_over_pending` |
| **G** | **OP-01: `starts_at <= now` → `starts_at < now`** | **PŘEŽILA (249 passed)** | — |
| H | BR-01: prázdný interval je platný | zachycena | `test_create_rejects_empty_interval` a další |
| I | OP-05: zamítnutí nekontroluje živost žádosti | zachycena | `test_reject_of_expired_request_expires_it` |
| J | BR-05: schválení nekontroluje neaktivní přístroj | zachycena | `test_approval_rechecks_instrument` a další |
| K | DRAFT přidán mezi blokující stavy | zachycena | `test_draft_and_cancelled_do_not_block[DRAFT]` a další |
| L | certifikát se nekontroluje proti kategorii | zachycena | `test_confirm_rejects_wrong_category_certification` |

---

## 2. Nálezy

### Nález 1 — NO — INCONSISTENT: výsledek C01 spiku závisí na konfiguraci serveru

**Tvrzení týmu**
- `docs/evidence-and-evolution.md:72-93`: „Postgres `timestamptz` neukladá pásmo, iba normalizuje na UTC… Databáza vracia UTC.“
- `docs/architecture-and-decisions.md:51-54`: „Testy čítajú `DATABASE_URL` … rozbehnú sa proti akémukoľvek Postgresu.“

**Důkaz**
- `tests/test_persistence_spike.py:68` ověřuje `loaded.starts_at.utcoffset() == timedelta(0)`.
- PostgreSQL ale vrací `timestamptz` převedené do časové zóny **session** (parametr `TimeZone`), ne vždy do UTC. Image `postgres:16` má výchozí nastavení UTC, nativní instalace obvykle přebírá zónu systému.

**Reprodukce**
```
# server s timezone = 'Europe/Prague'
pytest            -> 1 failed, 248 passed
                     FAILED tests/test_persistence_spike.py::test_reservation_round_trips_through_postgres
                     (utcoffset = 7200 s místo 0)
PGTZ=UTC pytest   -> 249 passed
```

**Dopad**
- Business logika v pořádku je, porovnávají se časy s časovou zónou.
- Mění se ale formát odpovědí API (`+01:00`/`+02:00` místo `Z`) a výsledek testové sady. Evidence nedeklaruje prostředí, na kterém závisí (slidy 21–22: „Environment / input defined“). Tvrzení „rozbehnú sa proti akémukoľvek Postgresu“ neplatí.

**Možnosti pro vlastníka**
- nastavit časovou zónu na spojení, např. `create_engine(..., connect_args={"options": "-c timezone=UTC"})` v `src/swilab/db.py` i v `tests/conftest.py`, a tím z tvrzení udělat vlastnost systému; nebo
- přeformulovat tvrzení v evidence a TBD-05 a podmínku „server/session v UTC“ zapsat jako deklarované prostředí.

---

### Nález 2 — PARTLY: hranice OP-01 `starts_at == now` není testovaná

**Tvrzení týmu**
- `docs/specification.md:343`: „`s <= currentTime` → zamietnuté“ (OP-01, START_IN_PAST).

**Důkaz**
- Mutace `if starts_at <= now:` → `if starts_at < now:` v `src/swilab/services/reservations.py:314` **přežila celou sadu (249 passed)**.
- Jediný test `tests/test_operations.py:100` (`test_create_rejects_past_start`) zkouší `starts_at = now - 1h`, tedy daleko od hranice.

**Proč na tom záleží**
Je to přesně vzor ze slidů 12 a 26: rozhodnutí mezi `<` a `<=` patří k chování a bez testu na samotné hranici ho nic nehlídá. U ostatních hranic (BR-01, BR-03, BR-04, BR-08, REQ-06) to tým dělá důsledně, mutace výše je zachytí.

**Návrh**
Doplnit jeden test: `create_reservation(..., starts_at=now, ends_at=now + HOUR, now=now)` → `ErrorCode.START_IN_PAST`.

---

### Nález 3 — NO — INCONSISTENT (tým o něm ví, odložený): REQ-16 vs. OP-04 v baseline v0.2

**Tvrzení**
- REQ-16 (`docs/specification.md:517-520`) a příklad ověření u OP-03 (`:592`): při souběhu zrušení a potvrzení „uspeje najviac jedno z nich“.
- OP-04 (`docs/specification.md:709-716`): když vyhraje *confirm*, následný *cancel* se posoudí podle nového stavu a daleko před začátkem **legitimně uspěje**. Obě operace tedy uspějí.

**Stav**
- Tým rozpor sám našel v C03 (`docs/evidence-and-evolution.md:500-524`, zbytkové riziko 6) a v C05 ho uvádí znovu (riziko 9). Testy pokrývají obě čtení (`test_at_most_one_operation_leaves_the_source_state`, `test_concurrent_cancel_and_confirm_on_same_reservation`).
- Specifikace je ale dál označená jako „schválená“ (§11), tabulka konzistence v §9 rozpor neuvádí a README v C02 DoD tvrdí „text, požiadavky a oba pohľady sú vzájomne konzistentné“.

**Co chybí**
Formální rozhodnutí vlastníka. Rozpor prošel dvěma checkpointy (C03, C05) bez rozhodnutí: buď v0.3 s analýzou dopadu (přeformulovat REQ-16 na „zrušení nikdy nevrátí úspech nad rezervací, která poté blokuje přístroj“), nebo zdůvodněné „bez změny“.

---

## 3. Checklist ostatních tvrzení

| Zdroj | Tvrzení | Stav | Důkaz |
|---|---|---|---|
| C02 | BR-01: sousední intervaly se nepřekrývají (slide 26) | **YES** | `test_availability_interval_boundaries`, `test_confirm_allows_adjacent_interval`; mutace A, B zachyceny |
| C02 | BR-04: `valid_until == starts_at` je neplatný certifikát | **YES** | mutace D zachycena třemi testy |
| C02 | BR-07: vedoucí nerozhoduje o vlastní žádosti | **YES** | mutace E zachycena |
| C02 | REQ-13: CONFIRMED má přednost jako důvod nedostupnosti | **YES** | mutace F zachycena |
| C02 | OP-01: odmítnutí `starts_at <= now` | **PARTLY** | nález 2 |
| C02 | REQ-16 ↔ OP-04 konzistentní | **NO — INCONSISTENT** | nález 3 |
| C02 | Chování běžící aplikace odpovídá spec (systémová úroveň) | **YES** | `scripts/demo.py` proti běžící aplikaci |
| C01/C02 | „Databáza vracia UTC“, testy běží proti libovolnému Postgresu | **NO — INCONSISTENT** | nález 1 |
| C03 | ADR-01: BR-02 má jediného vlastníka `enter_blocking_state()` pod zámkem přístroje | **YES** | AST kontrola `tests/test_architecture_conformance.py`, testy souběhu `tests/test_concurrency_req05.py`, mutace R8a/R8b, test READ COMMITTED |
| C03 | Architektura ↔ skutečná cesta volání (G2) | **YES** | `ELEMENTS` v conformance testu odpovídá tabulce v G2; mutace R11 (Approval Workflow volá politiku přímo) zachycena |
| C05 | Rozhodovací tabulky C05.8 ↔ `src/swilab/domain/transitions.py` ↔ testy | **YES** | oracle v `test_transitions.py` jsou explicitní hodnoty, ne výpočet z implementace (slide 10); 32/32 mutací zachyceno |
| C05 | DD-4: `EXPIRED` se commitne před zamítnutím | **YES** | `test_expiry_is_committed_before_the_operation_is_rejected` (čte druhé spojení); mutace M1/M1b |
| C04 | Kritérium kvality ↔ měření | **N/A** | repo žádné kritérium kvality netvrdí, spec ho záměrně nemá (`specification.md:1112`). ADR-01 (negativní důsledek 2) sám přiznává, že serializace na přístroj není změřená |
| — | Validace (slide 5): schvalovací tok je použitelný end-to-end | **N/A** pro verifikaci | bez notifikací a čtecí operace (TBD-03, TBD-09) tok použitelný není, tým to přiznává |

### Kandidát, kterého jsem zamítl (slide 27: pozorování → ověření → bez nálezu)

`decide_reservation` porovnává stav přes `is not` (`src/swilab/services/reservations.py:528`), přestože `src/swilab/domain/transitions.py:69` zdůvodňuje porovnání hodnotou (`==`). S ORM enumy je chování správné (stav načtený z DB je vždy člen enumu) a funkce patří do Approval Workflow, tedy mimo jednotku C05. Je to nekonzistence ve stylu, ne vada.

---

## 4. Celkové hodnocení

Repo má na úrovni studentského projektu velmi silnou evidenci:

- tvrzení jsou dohledatelná přes ID (REQ-, BR-, DD-, ADR-) od specifikace přes kód k testům,
- evidence jde reprodukovat (počty testů i výsledek mutačního skriptu sedí),
- tým si sám dělá mutační testy, nezávislé kontroly a zbytková rizika přiznává,
- oracle testů vycházejí ze specifikace, ne z implementace.

Tři nálezy výše jsou jediné, které jsem dokázal technicky doložit. Dva se týkají evidence a prostředí (nálezy 1 a 2), jeden otevřeného rozporu ve specifikaci (nález 3). V kódu jsem žádnou vadu chování nenašel.

## 5. Jak nálezy reprodukovat

```bash
# nález 1: server Postgres s jinou zónou než UTC (nebo PGTZ=Europe/Prague)
PGTZ=Europe/Prague pytest tests/test_persistence_spike.py   # -> 1 failed
PGTZ=UTC           pytest tests/test_persistence_spike.py   # -> 1 passed

# nález 2: na KOPII repozitáře změnit v src/swilab/services/reservations.py:314
#   if starts_at <= now:   ->   if starts_at < now:
pytest                                                      # -> 249 passed (mutace přežila)
```

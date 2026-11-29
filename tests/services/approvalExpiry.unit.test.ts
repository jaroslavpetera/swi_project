// CR-C11-01 (varianta C z C08): Reservation Lifecycle sám uloží EXPIRED čekající žádosti,
// které uplynul termín BR-06 — bez pokusu o Approve. Oracle je karta změny CR-C11-01
// (AC-C1…AC-C7, příklady V-05.11) a byl napsán před implementací.
// Bez databáze: port ReservationStore nahrazuje in-memory fake (C05 N3), hodiny jsou pevné.
import { beforeEach, describe, expect, it } from "vitest";
import { ReservationService } from "../../src/services/reservationService.js";
import { decideExpire } from "../../src/domain/lifecyclePolicy.js";
import { ReservationState as S } from "../../src/domain/types.js";
import { InMemoryReservationStore } from "../support/inMemoryReservationStore.js";
import { TestClock } from "../support/clock.js";

const VIP = "vip-room";
const OTHER = "salonek-2";
const startsAt = new Date("2027-06-01T18:00:00Z");
const endsAt = new Date("2027-06-01T20:00:00Z");
// BR-06: termín = startsAt − 30 min.
const deadline = new Date("2027-06-01T17:30:00Z");
const justBefore = new Date(deadline.getTime() - 60_000); // − 30:01

let store: InMemoryReservationStore;
let clock: TestClock;
let service: ReservationService;

beforeEach(() => {
  store = new InMemoryReservationStore();
  store.addResource(VIP, true);
  store.addResource(OTHER, true);
  clock = new TestClock(justBefore);
  service = new ReservationService(store, clock);
});

describe("V-05.11 decideExpire — stejné pravidlo BR-06 jako Approve", () => {
  const pending = { id: "p", resourceId: VIP, userId: "u", startsAt, endsAt, createdAt: startsAt, state: S.PENDING_APPROVAL };

  it("před termínem (−30:01) Keep, v termínu (−30:00) Close → EXPIRED", () => {
    expect(decideExpire(pending, justBefore)).toEqual({ kind: "Keep" });
    expect(decideExpire(pending, deadline)).toEqual({ kind: "Close", to: S.EXPIRED, cause: "APPROVAL_DEADLINE" });
  });

  it("jiný stav než PENDING_APPROVAL se nikdy neexpiruje (ani po začátku)", () => {
    for (const state of [S.DRAFT, S.CONFIRMED, S.REJECTED, S.CANCELLED, S.EXPIRED]) {
      expect(decideExpire({ ...pending, state }, endsAt)).toEqual({ kind: "Keep" });
    }
  });
});

describe("V-05.11 expireOverdueApprovals — Lifecycle ukládá EXPIRED bez Approve", () => {
  it("AC-C1/AC-C2: v −30:01 nic, v −30:00 uloží EXPIRED; ostatní stavy beze změny", async () => {
    const p = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    const draft = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.DRAFT });
    const confirmed = store.addReservation({ resourceId: OTHER, startsAt, endsAt, state: S.CONFIRMED });

    expect((await service.expireOverdueApprovals()).expired).toEqual([]);
    expect(store.stateOf(p.id)).toBe(S.PENDING_APPROVAL);

    clock.set(deadline);
    const result = await service.expireOverdueApprovals();
    expect(result.expired).toEqual([p.id]);
    expect(store.stateOf(p.id)).toBe(S.EXPIRED);
    expect(store.stateOf(draft.id)).toBe(S.DRAFT);
    expect(store.stateOf(confirmed.id)).toBe(S.CONFIRMED);
  });

  it("AC-C3: zápis jde přes zámek Resource a stav načtený pod ním (ADR-03)", async () => {
    const p = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(deadline);
    store.calls.length = 0;

    await service.expireOverdueApprovals();

    const lock = store.calls.indexOf(`lock:${VIP}`);
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(store.calls.indexOf("tx.findById")).toBeGreaterThan(lock);
    expect(store.calls.indexOf(`tx.transition:${S.EXPIRED}`)).toBeGreaterThan(lock);
    expect(store.calls.at(-1)).toBe("commit");
    expect(store.stateOf(p.id)).toBe(S.EXPIRED);
  });

  it("AC-C4: Approve, který commitne během čekání na zámek, vyhraje — worker žádost přeskočí", async () => {
    const p = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(deadline);
    store.whileWaitingForLock(() => {
      store.reservations.get(p.id)!.state = S.CONFIRMED;
    });

    const result = await service.expireOverdueApprovals();

    expect(result).toEqual({ expired: [], skipped: [p.id], failed: [] });
    expect(store.stateOf(p.id)).toBe(S.CONFIRMED);
  });

  it("AC-C4: Reject, který commitne během čekání na zámek, vyhraje — zůstane REJECTED", async () => {
    const p = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(deadline);
    store.whileWaitingForLock(() => {
      store.reservations.get(p.id)!.state = S.REJECTED;
    });

    expect((await service.expireOverdueApprovals()).skipped).toEqual([p.id]);
    expect(store.stateOf(p.id)).toBe(S.REJECTED);
  });

  it("AC-C5: opakovaný běh je bez účinku (idempotence) a EXPIRED je terminální", async () => {
    const p = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(endsAt);

    expect((await service.expireOverdueApprovals()).expired).toEqual([p.id]);
    expect(await service.expireOverdueApprovals()).toEqual({ expired: [], skipped: [], failed: [] });
    await expect(service.approveReservation(p.id)).rejects.toThrow(/EXPIRED/);
    await expect(service.rejectReservation(p.id)).rejects.toThrow(/EXPIRED/);
  });

  it("AC-C6: chyba u jedné žádosti nezastaví ostatní; vrátí se jako failed (retry příštím během)", async () => {
    const vanishing = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    const ok = store.addReservation({ resourceId: OTHER, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(deadline);
    // Žádost zmizí mezi výběrem kandidátů a zámkem → NotFound jen pro ni.
    store.whileWaitingForLock(() => {
      store.reservations.delete(vanishing.id);
    });

    const result = await service.expireOverdueApprovals();

    expect(result.failed.map((f) => f.id)).toEqual([vanishing.id]);
    expect(result.failed[0].error).toBeInstanceOf(Error);
    expect(result.expired).toEqual([ok.id]);
    expect(store.stateOf(ok.id)).toBe(S.EXPIRED);
  });

  it("rozsah na jeden Resource expiruje jen jeho žádosti", async () => {
    const vip = store.addReservation({ resourceId: VIP, startsAt, endsAt, state: S.PENDING_APPROVAL });
    const other = store.addReservation({ resourceId: OTHER, startsAt, endsAt, state: S.PENDING_APPROVAL });
    clock.set(deadline);

    expect((await service.expireOverdueApprovals({ resourceId: VIP })).expired).toEqual([vip.id]);
    expect(store.stateOf(other.id)).toBe(S.PENDING_APPROVAL);
  });
});

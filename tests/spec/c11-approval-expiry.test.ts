// CR-C11-01 (varianta C): aktivní expirace čekajících žádostí po termínu BR-06.
// Oracle = karta CR-C11-01 (AC-C1…AC-C6, V-05.11), napsaný před implementací.
// Skutečná hranice: Lifecycle → Prisma → DB; uložený stav čte druhé spojení (oracle) po commitu.
// Sweep je vždy omezený na Resource testu, aby neovlivnil žádosti souběžně běžících testů.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AddressInfo } from "node:net";
import { Server } from "node:http";
import { PrismaClient } from "../../src/database.js";
import { createApp } from "../../src/http/app.js";
import { ReservationRepository } from "../../src/repositories/reservationRepository.js";
import { ReservationService } from "../../src/services/reservationService.js";
import { ApprovalExpiryWorker } from "../../src/services/approvalExpiryWorker.js";
import type { Clock } from "../../src/domain/clock.js";

const prisma = new PrismaClient();
const oracle = new PrismaClient();
let server: Server;
let baseUrl: string;
let userId: string;
const createdResourceIds: string[] = [];

let currentTime = new Date("2027-07-01T08:00:00Z");
const clock: Clock = { now: () => new Date(currentTime) };
const service = new ReservationService(new ReservationRepository(prisma), clock);

const STARTS_AT = new Date("2027-07-10T18:00:00Z");
const ENDS_AT = new Date("2027-07-10T20:00:00Z");
const DEADLINE = new Date(STARTS_AT.getTime() - 30 * 60_000);
const at = (offsetMs: number) => new Date(DEADLINE.getTime() + offsetMs);

async function pending() {
  const resource = await prisma.resource.create({ data: { name: "C11 salonek", capacity: 10, requiresApproval: true } });
  createdResourceIds.push(resource.id);
  const r = await prisma.reservation.create({
    data: { userId, resourceId: resource.id, startsAt: STARTS_AT, endsAt: ENDS_AT, state: "PENDING_APPROVAL" },
  });
  return { resourceId: resource.id, id: r.id };
}

const stored = async (id: string) => (await oracle.reservation.findUniqueOrThrow({ where: { id } })).state;
const settle = <T>(p: Promise<T>) => p.then((value) => ({ ok: true as const, value }), (error) => ({ ok: false as const, error }));

beforeAll(async () => {
  const user = await prisma.user.create({ data: { name: "C11 Tester", email: `c11-${Date.now()}@test.local` } });
  userId = user.id;
  server = createApp(prisma, clock).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.reservation.deleteMany({ where: { resourceId: { in: createdResourceIds } } });
  await prisma.resource.deleteMany({ where: { id: { in: createdResourceIds } } });
  await prisma.user.delete({ where: { id: userId } });
  await Promise.all([prisma.$disconnect(), oracle.$disconnect()]);
});

describe("V-05.11 / CR-C11-01 — EXPIRED se uloží bez pokusu o Approve", () => {
  it("AC-C1/AC-C2: −30:01 zůstane PENDING_APPROVAL, −30:00 uloží EXPIRED; pak Approve 409, stůl volný", async () => {
    const { resourceId, id } = await pending();

    currentTime = at(-60_000);
    expect((await service.expireOverdueApprovals({ resourceId })).expired).toEqual([]);
    expect(await stored(id)).toBe("PENDING_APPROVAL");

    currentTime = at(0);
    expect((await service.expireOverdueApprovals({ resourceId })).expired).toEqual([id]);
    expect(await stored(id)).toBe("EXPIRED");

    const rows = await (await fetch(`${baseUrl}/resources/${resourceId}/reservations`)).json();
    expect(rows[0]).toMatchObject({ id, state: "EXPIRED", approvalOverdue: false });
    expect((await fetch(`${baseUrl}/reservations/${id}/approve`, { method: "POST" })).status).toBe(409);
    const availability = await (
      await fetch(`${baseUrl}/resources/${resourceId}/availability?start=${STARTS_AT.toISOString()}&end=${ENDS_AT.toISOString()}`)
    ).json();
    expect(availability.available).toBe(true);
  });

  it("AC-C4: souběh worker × Reject po termínu — vyhraje právě jeden, výsledek odpovídá uloženému stavu", async () => {
    currentTime = at(5 * 60_000);
    for (let round = 0; round < 10; round++) {
      const { resourceId, id } = await pending();
      const [sweep, reject] = await Promise.all([
        settle(service.expireOverdueApprovals({ resourceId })),
        settle(service.rejectReservation(id)),
      ]);
      expect(sweep.ok).toBe(true);
      const state = await stored(id);
      if (reject.ok) {
        expect(state).toBe("REJECTED");
        expect(sweep.ok && sweep.value.expired).toEqual([]);
      } else {
        expect(state).toBe("EXPIRED");
        expect(sweep.ok && sweep.value.expired).toEqual([id]);
      }
    }
  });

  it("AC-C4: souběh worker × Approve v termínu — vždy EXPIRED, nikdy CONFIRMED", async () => {
    currentTime = at(0);
    for (let round = 0; round < 10; round++) {
      const { resourceId, id } = await pending();
      const [sweep, approve] = await Promise.all([
        settle(service.expireOverdueApprovals({ resourceId })),
        settle(service.approveReservation(id)),
      ]);
      expect(sweep.ok).toBe(true);
      expect(approve.ok).toBe(false);
      expect(await stored(id)).toBe("EXPIRED");
      // Právě jeden z nich EXPIRED zapsal: buď worker (expired), nebo Approve (410, worker skipped).
      const expiredByWorker = sweep.ok && sweep.value.expired.includes(id);
      expect((approve as { error: Error }).error.message).toMatch(expiredByWorker ? /EXPIRED/ : /deadline/);
    }
  });

  it("AC-C1: před termínem worker nic nemění a Approve uloží CONFIRMED", async () => {
    currentTime = at(-60_000);
    const { resourceId, id } = await pending();
    const [sweep, approve] = await Promise.all([
      service.expireOverdueApprovals({ resourceId }),
      service.approveReservation(id),
    ]);
    expect(sweep.expired).toEqual([]);
    expect(approve.state).toBe("CONFIRMED");
    expect(await stored(id)).toBe("CONFIRMED");
  });

  it("AC-C6: worker v intervalu sám uloží EXPIRED bez dalšího zásahu", async () => {
    currentTime = at(0);
    const { resourceId, id } = await pending();
    const worker = new ApprovalExpiryWorker(() => service.expireOverdueApprovals({ resourceId }), 50);
    worker.start();
    try {
      const deadline = Date.now() + 5_000;
      while ((await stored(id)) !== "EXPIRED") {
        if (Date.now() > deadline) throw new Error("worker žádost neexpiroval do 5 s");
        await new Promise((r) => setTimeout(r, 25));
      }
    } finally {
      await worker.stop();
    }
    expect(await stored(id)).toBe("EXPIRED");
  });
});

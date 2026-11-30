// CR-C11-01 — plánovač expirace: jen spouští Lifecycle (expireOverdueApprovals) v intervalu.
// Sám stav nemění (ADR-03). Oracle: karta CR-C11-01 AC-C6/AC-C7, napsáno před implementací.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalExpiryWorker, parseExpiryInterval } from "../../src/services/approvalExpiryWorker.js";
import type { ExpirySweepResult } from "../../src/services/reservationService.js";

const empty: ExpirySweepResult = { expired: [], skipped: [], failed: [] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ApprovalExpiryWorker", () => {
  it("spustí běh hned po startu a pak v každém intervalu", async () => {
    const sweep = vi.fn(async () => empty);
    const worker = new ApprovalExpiryWorker(sweep, 60_000);

    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(sweep).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sweep).toHaveBeenCalledTimes(2);
    await worker.stop();
  });

  it("dva běhy se nepřekrývají — tick během běžícího běhu se přeskočí", async () => {
    let release!: () => void;
    const sweep = vi.fn(() => new Promise<ExpirySweepResult>((resolve) => (release = () => resolve(empty))));
    const worker = new ApprovalExpiryWorker(sweep, 1_000);

    worker.start();
    await vi.advanceTimersByTimeAsync(3_500);
    expect(sweep).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sweep).toHaveBeenCalledTimes(2);
    release();
    await worker.stop();
  });

  it("stop() počká na doběhnutí rozběhnutého běhu a další už nespustí", async () => {
    let release!: () => void;
    const sweep = vi.fn(() => new Promise<ExpirySweepResult>((resolve) => (release = () => resolve(empty))));
    const worker = new ApprovalExpiryWorker(sweep, 1_000);
    worker.start();
    await vi.advanceTimersByTimeAsync(0);

    let stopped = false;
    const stopping = worker.stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    release();
    await stopping;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).toHaveBeenCalledTimes(1);
  });

  it("AC-C7: loguje jen když něco expiroval nebo selhal; výjimka běhu proces neshodí", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const sweep = vi
      .fn<() => Promise<ExpirySweepResult>>()
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce({ expired: ["r1", "r2"], skipped: ["r3"], failed: [] })
      .mockResolvedValueOnce({ expired: [], skipped: [], failed: [{ id: "r4", error: new Error("boom") }] })
      .mockRejectedValueOnce(Object.assign(new Error("Server has closed the connection."), { code: "P1017" }))
      .mockResolvedValue(empty);
    const worker = new ApprovalExpiryWorker(sweep, 1_000);

    worker.start();
    await vi.advanceTimersByTimeAsync(3_000);
    await worker.stop();

    const infos = log.mock.calls.map((c) => JSON.parse(c[0] as string));
    const errors = err.mock.calls.map((c) => JSON.parse(c[0] as string));
    expect(infos).toEqual([
      expect.objectContaining({ level: "info", component: "expiry", event: "approvals_expired", count: 2, ids: ["r1", "r2"] }),
    ]);
    expect(errors).toEqual([
      expect.objectContaining({ level: "error", component: "expiry", event: "expiry_failed", id: "r4", cause: "boom" }),
      expect.objectContaining({ level: "error", component: "expiry", event: "sweep_failed", code: "P1017" }),
    ]);
    expect(sweep).toHaveBeenCalledTimes(4);
  });
});

describe("parseExpiryInterval (APPROVAL_EXPIRY_INTERVAL_MS)", () => {
  it("výchozí 60 s, 0 = vypnuto, nesmysl se odmítne", () => {
    expect(parseExpiryInterval(undefined)).toBe(60_000);
    expect(parseExpiryInterval("")).toBe(60_000);
    expect(parseExpiryInterval("5000")).toBe(5_000);
    expect(parseExpiryInterval("0")).toBe(0);
    expect(() => parseExpiryInterval("-1")).toThrow();
    expect(() => parseExpiryInterval("abc")).toThrow();
    expect(() => parseExpiryInterval("1.5")).toThrow();
  });

  it("horní mez časovače 2 147 483 647 ms projde, vyšší hodnota se odmítne (Node by ji změnil na 1 ms)", () => {
    expect(parseExpiryInterval("2147483647")).toBe(2_147_483_647);
    expect(() => parseExpiryInterval("2147483648")).toThrow(/2147483647/);
  });
});

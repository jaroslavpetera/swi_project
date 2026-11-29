import { PrismaClient } from "./database.js";
import { createApp } from "./http/app.js";
import { logEvent } from "./logging.js";
import { ReservationRepository } from "./repositories/reservationRepository.js";
import { ReservationService } from "./services/reservationService.js";
import { ApprovalExpiryWorker, parseExpiryInterval } from "./services/approvalExpiryWorker.js";

const prisma = new PrismaClient();
const app = createApp(prisma);
const port = Number(process.env.PORT ?? 3000);

// CR-C11-01: aktivní expirace čekajících žádostí (BR-06). 0 = vypnuto.
const expiryIntervalMs = parseExpiryInterval(process.env.APPROVAL_EXPIRY_INTERVAL_MS);
// Worker má vlastního klienta (vlastní pool spojení). Ve sdíleném poolu by po výpadku DB zůstalo
// jeho mrtvé spojení a první HTTP požadavek po obnově by na něm selhal (P1017, C10 S3).
// Takhle chybu po výpadku dostane jen worker: zaloguje ji a zopakuje v dalším intervalu.
const expiryPrisma = expiryIntervalMs > 0 ? new PrismaClient() : undefined;
const expiryWorker = expiryPrisma
  ? new ApprovalExpiryWorker(
      () => new ReservationService(new ReservationRepository(expiryPrisma)).expireOverdueApprovals(),
      expiryIntervalMs
    )
  : undefined;

const server = app.listen(port, () => {
  logEvent("info", "process", "startup", { port, pid: process.pid, approvalExpiryIntervalMs: expiryIntervalMs });
  console.log(`Reservation service listening on port ${port}`);
  console.log(`Index route: http://localhost:${port}/`);
  expiryWorker?.start();
});

// `on`, ne `once`: posluchač musí zůstat registrovaný i během ukončování. Exit-hook Prismy 5
// jinak (pod `tsx` CLI, tj. `npm run start`) usoudí, že signál nikdo neobsluhuje, a zavolá
// process.exit(130) dřív, než se zapíše `shutdown_complete`. Opakovaný signál ignorujeme.
let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logEvent("info", "process", "shutdown_requested", { signal });
    // Worker se zastaví první a doběhne rozběhnutý běh, aby se neodpojila DB uprostřed zápisu.
    void (expiryWorker?.stop() ?? Promise.resolve()).then(() => {
      server.close(() => {
        void Promise.all([prisma.$disconnect(), expiryPrisma?.$disconnect()]).then(() =>
          logEvent("info", "process", "shutdown_complete")
        );
      });
    });
  });
}

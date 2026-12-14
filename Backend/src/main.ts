import { PaymentWorker } from './modules/payments/index.js';
import { ReservationWorker } from './modules/rentals/infrastructure/reservation-worker.js';
import { Logger } from "@nestjs/common";
import { readServerConfig } from "./config/environment.js";
import { createApp } from "./create-app.js";

async function bootstrap() {
  const config = readServerConfig(process.env);
  const app = await createApp();
  await app.listen(config.port, config.host);
  const worker = app.get(ReservationWorker);
  const payments = app.get(PaymentWorker);
  let closing = false;
  const shutdown = () => {
    if (closing) return; closing = true;
    void Promise.all([worker.stop(),payments.stop()]).then(() => app.close()).catch(() => { Logger.error('Backend shutdown failed', 'Bootstrap'); process.exitCode = 1; });
  };
  process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
  worker.start(); payments.start();
  Logger.log(`Backend listening on ${await app.getUrl()}`, "Bootstrap");
}

void bootstrap().catch(() => {
  Logger.error(
    "Backend could not start. Check configuration and port availability.",
    "Bootstrap",
  );
  process.exitCode = 1;
});

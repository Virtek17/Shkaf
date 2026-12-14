import {
  Catch,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { DatabaseUnavailableError } from "../../database/database.service.js";

export class CatalogRequestError extends Error {
  constructor(
    readonly code: "INVALID_QUERY" | "PICKUP_POINT_NOT_FOUND" | "PRODUCT_NOT_FOUND",
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
  }
}

const databaseConnectionCodes = new Set([
  "P1000",
  "P1001",
  "P1002",
  "P1003",
  "P1010",
  "P1017",
  "P2024",
  "P2037",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "57P01",
  "57P02",
  "57P03",
  "53300",
  "28P01",
  "28000",
  "3D000",
]);
const adapterConnectionKinds = new Set([
  "DatabaseNotReachable",
  "ConnectionClosed",
  "SocketTimeout",
]);

export function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof DatabaseUnavailableError) return true;
  if (!error || typeof error !== "object") return false;
  if (
    "kind" in error &&
    typeof error.kind === "string" &&
    adapterConnectionKinds.has(error.kind)
  )
    return true;
  if ("code" in error && typeof error.code === "string") {
    if (databaseConnectionCodes.has(error.code) || error.code.startsWith("08"))
      return true;
  }
  if ("meta" in error && error.meta && typeof error.meta === "object") {
    const meta = error.meta as { driverAdapterError?: { cause?: unknown } };
    return (
      isDatabaseUnavailable(meta) ||
      isDatabaseUnavailable(meta.driverAdapterError?.cause)
    );
  }
  return false;
}

@Catch()
export class CatalogErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(CatalogErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const requestId = randomUUID();
    const response = host.switchToHttp().getResponse();
    const { httpAdapter } = this.adapterHost;
    if (error instanceof CatalogRequestError) {
      const invalid = error.code === "INVALID_QUERY";
      httpAdapter.reply(
        response,
        {
          code: error.code,
          message: invalid
            ? "Проверьте параметры запроса."
            : error.code === "PRODUCT_NOT_FOUND"
              ? "Вещь не найдена."
              : "Пункт выдачи не найден.",
          requestId,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
        invalid ? 400 : 404,
      );
      return;
    }
    const unavailable = isDatabaseUnavailable(error);
    const code = unavailable ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR";
    this.logger.error(`${code} requestId=${requestId}`);
    httpAdapter.reply(
      response,
      {
        code,
        message: unavailable
          ? "Каталог временно недоступен."
          : "Не удалось обработать запрос.",
        requestId,
      },
      unavailable ? 503 : 500,
    );
  }
}

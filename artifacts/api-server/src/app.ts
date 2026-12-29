import express, { type ErrorRequestHandler, type Express } from "express";
import compression from "compression";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { STATUS_CODES } from "node:http";
import path from "node:path";
import { authMiddleware } from "./middlewares/authMiddleware";
import router from "./routes";
import healthRouter from "./routes/health";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./lib/webhookHandlers";
import { mountFrontend } from "./lib/frontend";
import { makeMcpRouter } from "./routes/mcp";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0].replace(/^(\/(?:api\/)?(?:p|join)\/)[^/]+/, "$1[redacted]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
if (process.env.SETPIECE_MIGRATION_FREEZE === "true") {
  app.use("/api", healthRouter);
  app.use((_req, res) => {
    res.set({ "Cache-Control": "no-store", "Retry-After": "300" });
    res.status(503).json({ error: "SETPIECE maintenance in progress" });
  });
}

app.use(cookieParser());
app.use(makeMcpRouter());
// After MCP, whose event streams must not be buffered.
app.use(compression());
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",")
  : [];

if (process.env.REPLIT_DEV_DOMAIN) {
  allowedOrigins.push(`https://${process.env.REPLIT_DEV_DOMAIN}`);
}
if (process.env.REPLIT_DOMAINS) {
  for (const d of process.env.REPLIT_DOMAINS.split(",")) {
    allowedOrigins.push(`https://${d.trim()}`);
  }
}

app.use(
  cors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
  }),
);
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.post(
  '/api/billing/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const signature = req.headers['stripe-signature'];

    if (!signature) {
      res.status(400).json({ error: 'Missing stripe-signature' });
      return;
    }

    try {
      const sig = Array.isArray(signature) ? signature[0] : signature;

      if (!Buffer.isBuffer(req.body)) {
        logger.error('Stripe webhook: req.body is not a Buffer');
        res.status(400).json({ error: 'Webhook payload must be raw JSON' });
        return;
      }

      await WebhookHandlers.processWebhook(req.body as Buffer, sig);
      res.status(200).json({ received: true });
    } catch (error: unknown) {
      if (error instanceof Error && 'type' in error && error.type === 'StripeSignatureVerificationError') {
        logger.error('Stripe webhook signature rejected');
        res.status(400).json({ error: 'Invalid webhook signature' });
        return;
      }
      logger.error({ err: error instanceof Error ? error.message : String(error) }, 'Webhook error');
      res.status(500).json({ error: 'Webhook processing error' });
    }
  }
);

// Player links work without a login; their requests hold a few quiz answers, never drawings.
app.use("/api/p", express.json({ limit: "32kb" }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
const rejectInvalidAiBody: ErrorRequestHandler = (error, _req, res, next) => {
  if (![400, 413, 415].includes(error?.status)) { next(error); return; }
  res.status(error.status).json({ code: "input_invalid", error: "Invalid AI draft payload" });
};
app.use("/api/teams/:teamId/ai-drafts", rejectInvalidAiBody);
app.use("/api", healthRouter, authMiddleware, router);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});
// Ohne diesen Abschluss antwortet Express mit einer HTML-Seite und schreibt alle Abfragewerte ins Log, auch E-Mail-Adressen.
const answerApiError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) { next(error); return; }
  const status = error?.status >= 400 && error?.status < 500 ? error.status : 500;
  const cause = error?.cause ?? error;
  if (status === 500) req.log.error({ code: cause?.code, stack: cause?.stack }, "Unhandled API error");
  res.status(status).json({ error: STATUS_CODES[status] });
};
app.use("/api", answerApiError);

if (process.env.NODE_ENV === "production") {
  mountFrontend(app, path.resolve(import.meta.dirname, "../../setpiece/dist/public"));
}

export default app;

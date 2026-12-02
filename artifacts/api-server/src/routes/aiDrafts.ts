import { Router, type Request, type Response, type IRouter } from "express";
import { parseParam } from "../lib/authorization";
import { AiDraftError, analyzeAiDraft, getAiDraftStatus, saveAiDraft, saveAiDraftVariant } from "../lib/aiDraftService";

const router: IRouter = Router();
const route = "/teams/:teamId/ai-drafts";

function withTeam(operation: (req: Request, res: Response, userId: string, teamId: string) => Promise<void>) {
  return async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (req.method === "POST" && !req.is("application/json")) {
      res.status(415).json({ error: "Use application/json" });
      return;
    }
    try {
      await operation(req, res, req.user.id, parseParam(req.params.teamId));
    } catch (error) {
      if (error instanceof AiDraftError) {
        if (!res.destroyed) res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      req.log?.error("AI draft operation failed");
      if (!res.destroyed) res.status(500).json({ error: "AI draft operation failed" });
    }
  };
}

router.get(`${route}/status`, withTeam(async (_req, res, userId, teamId) => {
  res.json(await getAiDraftStatus(userId, teamId));
}));

router.post(`${route}/analyze`, withTeam(async (req, res, userId, teamId) => {
  const controller = new AbortController();
  const cancel = () => { if (!res.writableFinished) controller.abort(); };
  res.once("close", cancel);
  try {
    const result = await analyzeAiDraft(userId, teamId, req.body, controller.signal);
    if (!res.destroyed) res.json(result);
  } finally {
    res.off("close", cancel);
  }
}));

router.post(route, withTeam(async (req, res, userId, teamId) => {
  res.status(201).json(await saveAiDraft(userId, teamId, req.body));
}));

router.post(`${route}/variants`, withTeam(async (req, res, userId, teamId) => {
  res.status(201).json(await saveAiDraftVariant(userId, teamId, req.body));
}));

export default router;

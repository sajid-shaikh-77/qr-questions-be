import { Router } from "express";
import { createMongoRateLimiter } from "../middlewares/mongo-rate-limit.middleware.js";
import { createQuestionSubmissionController } from "../controllers/question-submit.controller.js";

const router = Router();

router.post(
    "/",
    createMongoRateLimiter({
        windowMs: 15 * 60 * 1000,
        buckets: [
            {
                scope: "question-submit-ip",
                limit: 10,
                identify: (req) => req.ip || req.socket.remoteAddress || "unknown"
            }
        ]
    }),
    createQuestionSubmissionController()
);

export default router;

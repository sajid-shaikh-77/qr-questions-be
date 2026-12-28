import { Router } from "express";
import { createPasswordResetController } from "../controllers/password-reset.controller.js";
import { createMongoRateLimiter } from "../middlewares/mongo-rate-limit.middleware.js";
import { passwordResetService } from "../services/password-reset.service.js";

const WINDOW_MS = 15 * 60 * 1000;
const ipIdentifier = (req) => req.ip || req.socket.remoteAddress || "unknown";
const normalizedEmailIdentifier = (req) =>
    typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : null;

export const createAuthRouter = ({
    service = passwordResetService
} = {}) => {
    const router = Router();
    const controller = createPasswordResetController(service);
    router.use((req, res, next) => {
        res.set({
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer"
        });
        next();
    });
    const forgotPasswordLimiter = createMongoRateLimiter({
        windowMs: WINDOW_MS,
        buckets: [
            { scope: "forgot-ip", limit: 20, identify: ipIdentifier },
            { scope: "forgot-email", limit: 3, identify: normalizedEmailIdentifier }
        ]
    });
    const validateTokenLimiter = createMongoRateLimiter({
        windowMs: WINDOW_MS,
        buckets: [{ scope: "reset-validate-ip", limit: 30, identify: ipIdentifier }]
    });
    const resetPasswordLimiter = createMongoRateLimiter({
        windowMs: WINDOW_MS,
        buckets: [{ scope: "reset-password-ip", limit: 10, identify: ipIdentifier }]
    });

    router.post("/forgot-password", forgotPasswordLimiter, controller.forgotPassword);
    router.get(
        "/reset-password/validate",
        validateTokenLimiter,
        controller.validateResetToken
    );
    router.post(
        "/reset-password",
        resetPasswordLimiter,
        controller.resetPassword
    );

    return router;
};

export default createAuthRouter();

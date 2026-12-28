import cookieParser from "cookie-parser";
import express from "express";
import cors from "cors"
import { createAuthRouter } from "./routes/auth.routes.js";
import adminRouter from "./routes/admin.routes.js";
import questionRouter from "./routes/question.routes.js";
import { APP_NAME } from "./constant.js";

export const createApp = ({ passwordResetService } = {}) => {
    const app = express();

    if (Number.isInteger(Number(process.env.TRUST_PROXY_HOPS))) {
        app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
    }

    app.use(cors({
        origin: process.env.CORS_ORIGIN,
        credentials: true
    }));

    app.use("/api/v1/questions", express.json({ limit: "1mb" }));
    app.use(express.json({ limit: "16Kb" }));
    app.use(express.urlencoded({ extended: true, limit: "16Kb" }));
    app.use(express.static("public"));
    app.use(cookieParser());

    app.get("/", (req, res) => {
        res.json({
            success: true,
            message: `${APP_NAME} backend is running`
        });
    });

    app.use("/api/auth", createAuthRouter({ service: passwordResetService }));
    app.use("/api/v1/admin", adminRouter);
    app.use("/api/v1/questions", questionRouter);

    app.use((err, req, res, next) => {
        console.error(err);

        res.status(err.statusCode || 500).json({
            success: false,
            message: err.message || "Internal Server Error",
            errors: err.errors || [],
            data: null
        });
    });

    return app;
};

export default createApp();
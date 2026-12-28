import { createHash, randomBytes } from "node:crypto";

export const createPasswordResetToken = () =>
    randomBytes(32).toString("hex");

export const hashPasswordResetToken = (token) =>
    createHash("sha256").update(token, "utf8").digest("hex");

export const isPasswordResetTokenFormatValid = (token) =>
    typeof token === "string" && /^[a-f0-9]{64}$/i.test(token);

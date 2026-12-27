import bcrypt from "bcrypt";
import { Admin } from "../models/admin.model.js";
import { ApiError } from "../utils/apiErrorHandler.js";
import {
    createPasswordResetToken,
    hashPasswordResetToken
} from "../utils/password-reset-token.js";
import { emailService as defaultEmailService } from "./email.service.js";

export const PASSWORD_RESET_TTL_MS = 20 * 60 * 1000;
const PASSWORD_RESET_TTL_MINUTES = PASSWORD_RESET_TTL_MS / (60 * 1000);

const logEmailFailure = (event, error) => {
    console.error(JSON.stringify({
        event,
        errorCode: error?.code || error?.name || "EmailDeliveryError"
    }));
};

export const createPasswordResetService = ({
    emailService = defaultEmailService,
    resetUrl,
    now = () => Date.now()
} = {}) => ({
    async requestReset(email) {
        try {
            emailService.assertReady();
        } catch (error) {
            logEmailFailure("password_reset_email_configuration_error", error);
            throw new ApiError(503, "Password recovery is temporarily unavailable");
        }

        const admin = await Admin.findOne({ email }).select("_id email");
        if (!admin) {
            return;
        }

        const rawToken = createPasswordResetToken();
        const tokenHash = hashPasswordResetToken(rawToken);
        const expiresAt = new Date(now() + PASSWORD_RESET_TTL_MS);
        const result = await Admin.updateOne(
            { _id: admin._id },
            {
                $set: {
                    passwordResetTokenHash: tokenHash,
                    passwordResetTokenExpiresAt: expiresAt
                }
            }
        );

        if (result.matchedCount !== 1) {
            return;
        }

        const link = new URL(resetUrl ?? process.env.FRONTEND_RESET_URL);
        link.searchParams.set("token", rawToken);

        try {
            await emailService.sendPasswordReset({
                to: admin.email,
                resetUrl: link.toString(),
                expiresInMinutes: PASSWORD_RESET_TTL_MINUTES
            });
        } catch (error) {
            logEmailFailure("password_reset_email_delivery_error", error);
            try {
                await Admin.updateOne(
                    { _id: admin._id, passwordResetTokenHash: tokenHash },
                    {
                        $unset: {
                            passwordResetTokenHash: 1,
                            passwordResetTokenExpiresAt: 1
                        }
                    }
                );
            } catch (cleanupError) {
                logEmailFailure("password_reset_token_cleanup_error", cleanupError);
            }
        }
    },

    async validateToken(token) {
        const admin = await Admin.findOne({
            passwordResetTokenHash: hashPasswordResetToken(token),
            passwordResetTokenExpiresAt: { $gt: new Date(now()) }
        }).select("_id");

        if (!admin) {
            throw new ApiError(400, "Reset link is invalid or expired");
        }
    },

    async resetPassword({ token, newPassword }) {
        const tokenHash = hashPasswordResetToken(token);
        const validToken = await Admin.exists({
            passwordResetTokenHash: tokenHash,
            passwordResetTokenExpiresAt: { $gt: new Date(now()) }
        });
        if (!validToken) {
            throw new ApiError(400, "Reset link is invalid or expired");
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        const admin = await Admin.findOneAndUpdate(
            {
                passwordResetTokenHash: tokenHash,
                passwordResetTokenExpiresAt: { $gt: new Date(now()) }
            },
            {
                $set: { password: passwordHash },
                $unset: {
                    passwordResetTokenHash: 1,
                    passwordResetTokenExpiresAt: 1,
                    refreshToken: 1
                },
                $inc: { sessionVersion: 1 }
            },
            {
                returnDocument: "after"
            }
        ).select("email");

        if (!admin) {
            throw new ApiError(400, "Reset link is invalid or expired");
        }

        try {
            await emailService.sendPasswordChanged({ to: admin.email });
        } catch (error) {
            logEmailFailure("password_changed_email_delivery_error", error);
        }
    }
});

export const passwordResetService = createPasswordResetService();

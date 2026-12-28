import { ApiError } from "../utils/apiErrorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
    forgotPasswordSchema,
    resetPasswordSchema,
    validateResetTokenSchema
} from "../validators/password-reset.validator.js";

const GENERIC_REQUEST_MESSAGE =
    "If an account exists for that email, a password reset link will be sent.";

const parseRequest = (schema, input) => {
    const result = schema.safeParse(input);
    if (!result.success) {
        const errors = result.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message
        }));
        throw new ApiError(400, "Invalid request", errors);
    }
    return result.data;
};

export const createPasswordResetController = (passwordResetService) => ({
    forgotPassword: asyncHandler(async (req, res) => {
        const { email } = parseRequest(forgotPasswordSchema, req.body);
        await passwordResetService.requestReset(email);
        return res.status(202).json({
            success: true,
            message: GENERIC_REQUEST_MESSAGE
        });
    }),

    validateResetToken: asyncHandler(async (req, res) => {
        const { token } = parseRequest(validateResetTokenSchema, req.query);
        await passwordResetService.validateToken(token);
        return res.status(200).json({
            success: true,
            data: { valid: true },
            message: "Reset link is valid"
        });
    }),

    resetPassword: asyncHandler(async (req, res) => {
        const input = parseRequest(resetPasswordSchema, req.body);
        await passwordResetService.resetPassword(input);
        return res.status(200).json({
            success: true,
            message: "Password reset successfully. Please sign in with your new password."
        });
    })
});

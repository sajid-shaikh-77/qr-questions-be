import { z } from "zod";

const emailSchema = z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase());

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/i);

const passwordSchema = z
    .string()
    .min(12)
    .max(128)
    .refine((password) => Buffer.byteLength(password, "utf8") <= 72);

export const forgotPasswordSchema = z.object({
    email: emailSchema
});

export const validateResetTokenSchema = z.object({
    token: tokenSchema
});

export const resetPasswordSchema = z
    .object({
        token: tokenSchema,
        newPassword: passwordSchema,
        confirmPassword: z.string()
    })
    .refine((body) => body.newPassword === body.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match"
    });

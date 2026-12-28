import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
    createPasswordResetToken,
    hashPasswordResetToken,
    isPasswordResetTokenFormatValid
} from "../src/utils/password-reset-token.js";
import {
    forgotPasswordSchema,
    resetPasswordSchema,
    validateResetTokenSchema
} from "../src/validators/password-reset.validator.js";
import {
    passwordChangedEmail,
    passwordResetEmail
} from "../src/templates/password-reset.email.js";
import { createEmailService } from "../src/services/email.service.js";

test("reset tokens have 256 bits of random material and are stored as SHA-256 digests", () => {
    const token = createPasswordResetToken();
    const secondToken = createPasswordResetToken();

    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(isPasswordResetTokenFormatValid(token), true);
    assert.notEqual(token, secondToken);
    assert.equal(
        hashPasswordResetToken(token),
        createHash("sha256").update(token).digest("hex")
    );
    assert.notEqual(hashPasswordResetToken(token), token);
});

test("request validation normalizes email and rejects malformed tokens", () => {
    assert.deepEqual(
        forgotPasswordSchema.parse({ email: "  ADMIN@Example.com " }),
        { email: "admin@example.com" }
    );
    assert.equal(
        validateResetTokenSchema.safeParse({ token: "short" }).success,
        false
    );
});

test("reset password validation enforces confirmation and bcrypt byte limits", () => {
    const token = createPasswordResetToken();
    const matchingPasswords = {
        token,
        newPassword: "a-secure-long-passphrase",
        confirmPassword: "a-secure-long-passphrase"
    };

    assert.equal(resetPasswordSchema.safeParse(matchingPasswords).success, true);
    assert.equal(
        resetPasswordSchema.safeParse({
            ...matchingPasswords,
            confirmPassword: "not-the-same-password"
        }).success,
        false
    );
    assert.equal(
        resetPasswordSchema.safeParse({
            ...matchingPasswords,
            newPassword: "a".repeat(73),
            confirmPassword: "a".repeat(73)
        }).success,
        false
    );
});

test("reset email escapes HTML links and notification omits password data", () => {
    const resetEmail = passwordResetEmail({
        resetUrl: "https://example.test/reset?token=abc&next='x'",
        expiresInMinutes: 20
    });
    const changedEmail = passwordChangedEmail();

    assert.match(resetEmail.html, /&amp;/);
    assert.match(resetEmail.html, /&#39;/);
    assert.match(resetEmail.text, /20 minutes/);
    assert.doesNotMatch(changedEmail.text, /password is:/i);
    assert.doesNotMatch(changedEmail.html, /password is:/i);
});

test("SMTP transport requires TLS and disables filesystem and URL access", async () => {
    let transportOptions;
    const sentMessages = [];
    const service = createEmailService({
        env: {
            NODE_ENV: "production",
            SMTP_HOST: "smtp.resend.com",
            SMTP_PORT: "465",
            SMTP_USER: "resend",
            SMTP_PASSWORD: "test-api-key",
            SMTP_FROM: "Ask Majlis <no-reply@example.com>",
            FRONTEND_RESET_URL: "https://frontend.example.test/reset"
        },
        transportFactory(options) {
            transportOptions = options;
            return { sendMail: async (message) => sentMessages.push(message) };
        }
    });

    service.assertReady();
    await service.sendPasswordChanged({ to: "admin@example.com" });

    assert.equal(transportOptions.secure, true);
    assert.equal(transportOptions.disableFileAccess, true);
    assert.equal(transportOptions.disableUrlAccess, true);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, "admin@example.com");
    assert.equal(sentMessages[0].subject, "Your Ask Majlis password was changed");
});

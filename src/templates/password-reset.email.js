import { APP_NAME } from "../constant.js";

const escapeHtml = (value) =>
    value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);

export const passwordResetEmail = ({ resetUrl, expiresInMinutes }) => ({
    subject: `Reset your ${APP_NAME} password`,
    text: [
        "We received a request to reset the password for your account.",
        `Use this link within ${expiresInMinutes} minutes:`,
        resetUrl,
        "If you did not request a reset, you can ignore this email."
    ].join("\n\n"),
    html: `
        <p>We received a request to reset the password for your account.</p>
        <p><a href="${escapeHtml(resetUrl)}">Reset your password</a></p>
        <p>This link expires in ${expiresInMinutes} minutes and can only be used once.</p>
        <p>If you did not request a reset, you can ignore this email.</p>
    `
});

export const passwordChangedEmail = () => ({
    subject: `Your ${APP_NAME} password was changed`,
    text: [
        "The password for your account was changed.",
        "If you did not make this change, contact support immediately."
    ].join("\n\n"),
    html: `
        <p>The password for your account was changed.</p>
        <p>If you did not make this change, contact support immediately.</p>
    `
});

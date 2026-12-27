import nodemailer from "nodemailer";
import { passwordChangedEmail, passwordResetEmail } from "../templates/password-reset.email.js";

export const createEmailService = ({
    env = process.env,
    transportFactory = nodemailer.createTransport
} = {}) => {
    let transporter;

    const getConfiguration = () => {
        const port = Number(env.SMTP_PORT);
        const resetUrl = env.FRONTEND_RESET_URL;

        if (
            !env.SMTP_HOST ||
            !Number.isInteger(port) ||
            port < 1 ||
            port > 65535 ||
            !env.SMTP_USER ||
            !env.SMTP_PASSWORD ||
            !env.SMTP_FROM ||
            !resetUrl
        ) {
            throw new Error("Password recovery email configuration is incomplete");
        }

        const parsedResetUrl = new URL(resetUrl);
        if (!["http:", "https:"].includes(parsedResetUrl.protocol)) {
            throw new Error("FRONTEND_RESET_URL must use HTTP or HTTPS");
        }
        if (env.NODE_ENV === "production" && parsedResetUrl.protocol !== "https:") {
            throw new Error("FRONTEND_RESET_URL must use HTTPS in production");
        }

        return { port, resetUrl };
    };

    const getTransporter = () => {
        const { port } = getConfiguration();
        if (!transporter) {
            transporter = transportFactory({
                host: env.SMTP_HOST,
                port,
                secure: port === 465,
                requireTLS: port !== 465,
                auth: {
                    user: env.SMTP_USER,
                    pass: env.SMTP_PASSWORD
                },
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 20000,
                disableFileAccess: true,
                disableUrlAccess: true
            });
        }
        return transporter;
    };

    return {
        assertReady() {
            getConfiguration();
        },

        async sendPasswordReset({ to, resetUrl, expiresInMinutes }) {
            const message = passwordResetEmail({ resetUrl, expiresInMinutes });
            await getTransporter().sendMail({
                from: env.SMTP_FROM,
                to,
                ...message
            });
        },

        async sendPasswordChanged({ to }) {
            const message = passwordChangedEmail();
            await getTransporter().sendMail({
                from: env.SMTP_FROM,
                to,
                ...message
            });
        }
    };
};

export const emailService = createEmailService();

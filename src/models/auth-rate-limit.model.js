import mongoose from "mongoose";

const authRateLimitSchema = new mongoose.Schema({
    keyHash: {
        type: String,
        required: true
    },
    windowStart: {
        type: Number,
        required: true
    },
    count: {
        type: Number,
        required: true
    },
    expiresAt: {
        type: Date,
        required: true
    }
});

authRateLimitSchema.index(
    { keyHash: 1, windowStart: 1 },
    { unique: true }
);
authRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthRateLimit = mongoose.model("authRateLimit", authRateLimitSchema);

import { createHmac } from "node:crypto";
import { AuthRateLimit } from "../models/auth-rate-limit.model.js";

let indexInitialization;

const ensureIndexes = () => {
    indexInitialization ??= AuthRateLimit.createIndexes();
    return indexInitialization;
};

const consumeBucket = async ({ keyHash, windowStart, windowMs }) => {
    const filter = { keyHash, windowStart };
    const update = {
        $inc: { count: 1 },
        $setOnInsert: {
            expiresAt: new Date(windowStart + windowMs * 2)
        }
    };

    try {
        return await AuthRateLimit.findOneAndUpdate(filter, update, {
            upsert: true,
            returnDocument: "after"
        });
    } catch (error) {
        if (error?.code !== 11000) {
            throw error;
        }

        return AuthRateLimit.findOneAndUpdate(filter, update, {
            returnDocument: "after"
        });
    }
};

export const createMongoRateLimiter = ({ windowMs, buckets }) => {
    return async (req, res, next) => {
        try {
            await ensureIndexes();

            const hashSecret = process.env.RATE_LIMIT_HASH_SECRET;
            if (!hashSecret || hashSecret.length < 32) {
                throw new Error("RATE_LIMIT_HASH_SECRET must contain at least 32 characters");
            }

            const now = Date.now();
            const windowStart = Math.floor(now / windowMs) * windowMs;
            const identifiers = buckets
                .map(({ scope, limit, identify }) => {
                    const identifier = identify(req);
                    if (!identifier) {
                        return null;
                    }

                    const keyHash = createHmac("sha256", hashSecret)
                        .update(`${scope}:${identifier}`)
                        .digest("hex");

                    return { keyHash, limit };
                })
                .filter(Boolean);

            const results = await Promise.all(
                identifiers.map(({ keyHash }) =>
                    consumeBucket({ keyHash, windowStart, windowMs })
                )
            );
            const blockedIndex = results.findIndex(
                (result, index) => result.count > identifiers[index].limit
            );

            if (blockedIndex !== -1) {
                const retryAfter = Math.max(
                    1,
                    Math.ceil((windowStart + windowMs - now) / 1000)
                );
                res.set("Retry-After", String(retryAfter));
                return res.status(429).json({
                    success: false,
                    message: "Too many requests. Please try again later."
                });
            }

            return next();
        } catch (error) {
            return next(error);
        }
    };
};

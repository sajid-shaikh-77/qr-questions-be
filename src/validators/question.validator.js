import { z } from "zod";

const audioDataUrlSchema = z
    .string()
    .max(900_000)
    .regex(
        /^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*;base64,(?:[a-z0-9+/]{4})*(?:[a-z0-9+/]{2}==|[a-z0-9+/]{3}=)?$/i,
        "Audio must be a base64 audio data URL"
    )
    .refine((value) => value.slice(value.indexOf(",") + 1).length > 0, {
        message: "Audio data cannot be empty"
    });

export const submitQuestionSchema = z
    .object({
        room: z.string().trim().min(1).max(100),
        text: z.string().trim().max(5000).nullable().optional(),
        audio: audioDataUrlSchema.nullable().optional()
    })
    .transform(({ room, text, audio }) => ({
        room,
        text: text || null,
        audio: audio || null
    }))
    .refine(({ text, audio }) => Boolean(text || audio), {
        path: ["text"],
        message: "Provide text, audio, or both"
    });

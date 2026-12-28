import assert from "node:assert/strict";
import test from "node:test";
import { serializeQuestion } from "../src/services/question.service.js";
import { submitQuestionSchema } from "../src/validators/question.validator.js";

test("question response matches the frontend sample structure", () => {
    const question = serializeQuestion({
        _id: "507f1f77bcf86cd799439011",
        roomId: { slug: "room:main" },
        text: null,
        audioUrl: "data:audio/webm;base64,abc123",
        createdAt: new Date("2026-01-18T13:32:54.017Z"),
        status: "pending",
        deletedAt: null,
        updatedAt: new Date("2026-01-18T13:32:54.017Z")
    });

    assert.deepEqual(question, {
        id: "507f1f77bcf86cd799439011",
        room: "room:main",
        text: null,
        audio: "data:audio/webm;base64,abc123",
        createdAt: "2026-01-18T13:32:54.017Z",
        status: "pending"
    });
});

test("question serialization preserves null audio and text values", () => {
    const question = serializeQuestion({
        _id: "507f1f77bcf86cd799439012",
        roomId: null,
        text: "What is your name?",
        audioUrl: null,
        createdAt: "2026-01-18T13:59:18.198Z",
        status: "pending"
    });

    assert.deepEqual(question, {
        id: "507f1f77bcf86cd799439012",
        room: null,
        text: "What is your name?",
        audio: null,
        createdAt: "2026-01-18T13:59:18.198Z",
        status: "pending"
    });
});

test("question submission accepts text, audio, or both and rejects empty payloads", () => {
    const audio = "data:audio/webm;base64,AAAA";

    assert.equal(
        submitQuestionSchema.safeParse({
            room: " room:main ",
            text: " What is your name? ",
            audio: null
        }).data.text,
        "What is your name?"
    );
    assert.equal(
        submitQuestionSchema.safeParse({
            room: "room:main",
            text: null,
            audio
        }).success,
        true
    );
    assert.equal(
        submitQuestionSchema.safeParse({
            room: "room:main",
            text: null,
            audio: `data:audio/webm;base64,${"A".repeat(20_000)}`
        }).success,
        true
    );
    assert.equal(
        submitQuestionSchema.safeParse({
            room: "room:main",
            text: "Question with audio",
            audio
        }).success,
        true
    );
    assert.equal(
        submitQuestionSchema.safeParse({
            room: "room:main",
            text: " ",
            audio: null
        }).success,
        false
    );
    assert.equal(
        submitQuestionSchema.safeParse({
            room: "room:main",
            text: null,
            audio: "data:image/png;base64,AAAA"
        }).success,
        false
    );
});

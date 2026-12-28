import assert from "node:assert/strict";
import { before, beforeEach, after, test } from "node:test";
import { existsSync } from "node:fs";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { Admin } from "../src/models/admin.model.js";
import { AuthRateLimit } from "../src/models/auth-rate-limit.model.js";
import { Question } from "../src/models/question.model.js";
import { Room } from "../src/models/room.model.js";
import { verifyJWT } from "../src/middlewares/auth.middleware.js";
import { createPasswordResetService } from "../src/services/password-reset.service.js";
import { hashPasswordResetToken } from "../src/utils/password-reset-token.js";

const hashSecret = "test-rate-limit-secret-that-is-long-enough";
process.env.RATE_LIMIT_HASH_SECRET = hashSecret;
process.env.ACCESS_TOKEN_SECRET = "test-access-secret-for-integration-tests";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret-for-integration-tests";
const windowsRoot = process.env.SystemRoot || "C:\\Windows";
const hasWindowsRuntime = [
    `${windowsRoot}\\System32\\VCRUNTIME140.dll`,
    `${windowsRoot}\\System32\\VCRUNTIME140_1.dll`,
    `${windowsRoot}\\System32\\MSVCP140.dll`
].every(existsSync);
const integrationSkip =
    process.platform === "win32" &&
    !process.env.MONGOMS_SYSTEM_BINARY &&
    !hasWindowsRuntime
        ? "MongoDB integration tests need the Microsoft Visual C++ Redistributable on Windows"
        : false;

let mongoServer;
let app;
let fakeEmailService;
let sentResetEmails;
let sentChangeEmails;
let failResetEmail;

const makeAdmin = (email = "admin@example.com") =>
    Admin.create({
        email,
        password: "existing-admin-password",
        refreshToken: "existing-refresh-token",
        sessionVersion: 0
    });

const readStoredResetToken = async (adminId) => {
    const admin = await Admin.findById(adminId).select(
        "+passwordResetTokenHash +passwordResetTokenExpiresAt"
    );
    return admin.passwordResetTokenHash;
};

const extractToken = (email) =>
    new URL(email.resetUrl).searchParams.get("token");

before(async () => {
    if (integrationSkip) {
        return;
    }
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri(), {
        dbName: "password-reset-tests"
    });
    await Promise.all([
        Admin.init(),
        AuthRateLimit.init(),
        Question.init(),
        Room.init()
    ]);

    sentResetEmails = [];
    sentChangeEmails = [];
    failResetEmail = false;
    fakeEmailService = {
        assertReady() {},
        async sendPasswordReset(message) {
            if (failResetEmail) {
                throw Object.assign(new Error("SMTP unavailable"), {
                    code: "ETIMEDOUT"
                });
            }
            sentResetEmails.push(message);
        },
        async sendPasswordChanged(message) {
            sentChangeEmails.push(message);
        }
    };

    const passwordResetService = createPasswordResetService({
        emailService: fakeEmailService,
        resetUrl: "https://frontend.example.test/reset-password"
    });
    app = createApp({ passwordResetService });
});

beforeEach(async () => {
    if (integrationSkip) {
        return;
    }
    await Promise.all([
        Admin.deleteMany({}),
        AuthRateLimit.deleteMany({}),
        Question.deleteMany({}),
        Room.deleteMany({})
    ]);
    sentResetEmails.length = 0;
    sentChangeEmails.length = 0;
    failResetEmail = false;
});

after(async () => {
    if (!mongoServer) {
        return;
    }
    await mongoose.disconnect();
    await mongoServer?.stop();
});

test("forgot password gives identical generic responses and stores only a token hash", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    const existingResponse = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "ADMIN@example.com" });
    const missingResponse = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "unknown@example.com" });

    assert.equal(existingResponse.status, 202);
    assert.deepEqual(existingResponse.body, missingResponse.body);
    assert.equal(sentResetEmails.length, 1);

    const token = extractToken(sentResetEmails[0]);
    const storedHash = await readStoredResetToken(admin._id);
    assert.equal(storedHash, hashPasswordResetToken(token));
    assert.notEqual(storedHash, token);
});

test("a new reset request invalidates the previously issued link", { skip: integrationSkip }, async () => {
    await makeAdmin();
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);
    const firstToken = extractToken(sentResetEmails[0]);

    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);
    const secondToken = extractToken(sentResetEmails[1]);

    await request(app)
        .get("/api/auth/reset-password/validate")
        .query({ token: firstToken })
        .expect(400);
    await request(app)
        .get("/api/auth/reset-password/validate")
        .query({ token: secondToken })
        .expect(200);
});

test("reset atomically changes the password, consumes the token, and revokes sessions", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);
    const token = extractToken(sentResetEmails[0]);

    const protectedApp = express();
    protectedApp.get("/protected", verifyJWT, (req, res) =>
        res.status(200).json({ id: req.admin.id })
    );
    const accessToken = jwt.sign(
        { _id: admin._id, sessionVersion: 0 },
        process.env.ACCESS_TOKEN_SECRET
    );
    await request(protectedApp)
        .get("/protected")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

    const resetResponse = await request(app)
        .post("/api/auth/reset-password")
        .send({
            token,
            newPassword: "a-new-secure-password",
            confirmPassword: "a-new-secure-password"
        })
        .expect(200);

    const updatedAdmin = await Admin.findById(admin._id).select(
        "+passwordResetTokenHash +passwordResetTokenExpiresAt +refreshToken"
    );
    assert.equal(await updatedAdmin.isPasswordCorrect("a-new-secure-password"), true);
    assert.equal(updatedAdmin.passwordResetTokenHash, undefined);
    assert.equal(updatedAdmin.passwordResetTokenExpiresAt, undefined);
    assert.equal(updatedAdmin.refreshToken, undefined);
    assert.equal(updatedAdmin.sessionVersion, 1);
    assert.equal(sentChangeEmails.length, 1);
    assert.equal(resetResponse.body.success, true);

    await request(protectedApp)
        .get("/protected")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(401);
    await request(app)
        .post("/api/auth/reset-password")
        .send({
            token,
            newPassword: "a-new-secure-password",
            confirmPassword: "a-new-secure-password"
        })
        .expect(400);
});

test("only one of two concurrent requests can consume a token", { skip: integrationSkip }, async () => {
    await makeAdmin();
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);
    const token = extractToken(sentResetEmails[0]);
    const payload = (password) => ({
        token,
        newPassword: password,
        confirmPassword: password
    });

    const responses = await Promise.all([
        request(app).post("/api/auth/reset-password").send(payload("first-new-password")),
        request(app).post("/api/auth/reset-password").send(payload("second-new-password"))
    ]);

    assert.deepEqual(
        responses.map((response) => response.status).sort(),
        [200, 400]
    );
    assert.equal(sentChangeEmails.length, 1);
});

test("expired tokens cannot be validated or consumed", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);
    const token = extractToken(sentResetEmails[0]);
    await Admin.updateOne(
        { _id: admin._id },
        { $set: { passwordResetTokenExpiresAt: new Date(Date.now() - 1) } }
    );

    await request(app)
        .get("/api/auth/reset-password/validate")
        .query({ token })
        .expect(400);
    await request(app)
        .post("/api/auth/reset-password")
        .send({
            token,
            newPassword: "another-new-password",
            confirmPassword: "another-new-password"
        })
        .expect(400);
});

test("malformed input is rejected and requests are limited by normalized email", { skip: integrationSkip }, async () => {
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "not-an-email" })
        .expect(400);

    for (let attempt = 0; attempt < 3; attempt += 1) {
        await request(app)
            .post("/api/auth/forgot-password")
            .send({ email: "admin@example.com" })
            .expect(202);
    }

    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "ADMIN@example.com" })
        .expect(429)
        .expect("Retry-After", /^\d+$/);
});

test("SMTP failure leaves no usable reset token and preserves the generic response", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    failResetEmail = true;

    const response = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);

    const updatedAdmin = await Admin.findById(admin._id).select(
        "+passwordResetTokenHash"
    );
    assert.equal(updatedAdmin.passwordResetTokenHash, undefined);
    assert.match(response.body.message, /If an account exists/);
});

test("validate endpoint does not cache valid-token responses", { skip: integrationSkip }, async () => {
    await makeAdmin();
    await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "admin@example.com" })
        .expect(202);

    const response = await request(app)
        .get("/api/auth/reset-password/validate")
        .query({ token: extractToken(sentResetEmails[0]) })
        .expect(200);

    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["referrer-policy"], "no-referrer");
});

test("admin list and selected-question GETs return the sample question structure", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    const room = await Room.create({
        name: "Main room",
        slug: "room:main"
    });
    const olderCreatedAt = new Date("2026-01-18T13:32:54.017Z");
    const newerCreatedAt = new Date("2026-01-18T13:59:18.198Z");
    const audioQuestion = await Question.create({
        roomId: room._id,
        type: "audio",
        text: null,
        audioUrl: "data:audio/webm;base64,abc123",
        createdAt: olderCreatedAt,
        status: "pending"
    });
    const textQuestion = await Question.create({
        roomId: room._id,
        type: "text",
        text: "What is your name?",
        audioUrl: null,
        createdAt: newerCreatedAt,
        status: "pending"
    });
    await Question.create({
        roomId: room._id,
        type: "text",
        text: "Deleted question",
        deletedAt: new Date(),
        status: "pending"
    });
    const accessToken = jwt.sign(
        { _id: admin._id, sessionVersion: 0 },
        process.env.ACCESS_TOKEN_SECRET
    );

    const allQuestions = await request(app)
        .get("/api/v1/admin/questions")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

    assert.deepEqual(
        allQuestions.body.data.map((question) => question.id),
        [textQuestion._id.toString(), audioQuestion._id.toString()]
    );
    assert.deepEqual(Object.keys(allQuestions.body.data[1]), [
        "id",
        "room",
        "text",
        "audio",
        "createdAt",
        "status"
    ]);
    assert.equal(allQuestions.body.data[1].room, "room:main");
    assert.equal(allQuestions.body.data[1].audio, "data:audio/webm;base64,abc123");
    assert.equal(allQuestions.body.data[1].createdAt, olderCreatedAt.toISOString());

    const selectedQuestion = await request(app)
        .get(`/api/v1/admin/questions/${audioQuestion._id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.deepEqual(selectedQuestion.body.data, allQuestions.body.data[1]);

    await request(app)
        .get("/api/v1/admin/questions/not-an-object-id")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(400);
    await request(app)
        .get(`/api/v1/admin/questions/${new mongoose.Types.ObjectId()}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(404);
    await request(app)
        .get("/api/v1/admin/questions")
        .expect(401);
});

test("frontend can submit an audio question with the sample shape", { skip: integrationSkip }, async () => {
    await Room.create({
        name: "Main room",
        slug: "room:main"
    });
    const audio = `data:audio/webm;base64,${"A".repeat(20_000)}`;
    const response = await request(app)
        .post("/api/v1/questions")
        .send({
            id: "client-controlled-id",
            room: "room:main",
            text: null,
            audio,
            createdAt: "2000-01-01T00:00:00.000Z",
            status: "rejected"
        })
        .expect(201);

    assert.deepEqual(Object.keys(response.body.data), [
        "id",
        "room",
        "text",
        "audio",
        "createdAt",
        "status"
    ]);
    assert.equal(response.body.data.room, "room:main");
    assert.equal(response.body.data.text, null);
    assert.equal(response.body.data.audio, audio);
    assert.equal(response.body.data.status, "pending");
    assert.notEqual(response.body.data.id, "client-controlled-id");
    assert.notEqual(response.body.data.createdAt, "2000-01-01T00:00:00.000Z");

    const storedQuestion = await Question.findById(response.body.data.id);
    assert.equal(storedQuestion.type, "audio");
    assert.equal(storedQuestion.audioUrl, audio);
});

test("frontend can submit text and mixed questions only to active rooms", { skip: integrationSkip }, async () => {
    await Room.create({
        name: "Main room",
        slug: "room:main"
    });
    await Room.create({
        name: "Archived room",
        slug: "room:archived",
        active: false
    });

    const textResponse = await request(app)
        .post("/api/v1/questions")
        .send({
            room: "room:main",
            text: "What is your name?",
            audio: null
        })
        .expect(201);
    assert.equal(textResponse.body.data.text, "What is your name?");
    assert.equal(textResponse.body.data.audio, null);

    const mixedResponse = await request(app)
        .post("/api/v1/questions")
        .send({
            room: "room:main",
            text: "Can you repeat that?",
            audio: "data:audio/webm;base64,AAAA"
        })
        .expect(201);
    assert.equal(mixedResponse.body.data.text, "Can you repeat that?");
    assert.equal(mixedResponse.body.data.audio, "data:audio/webm;base64,AAAA");

    await request(app)
        .post("/api/v1/questions")
        .send({
            room: "room:archived",
            text: "Do not accept this",
            audio: null
        })
        .expect(404);
    await request(app)
        .post("/api/v1/questions")
        .send({
            room: "room:main",
            text: "  ",
            audio: null
        })
        .expect(400);
});

test("admin can move a pending question to selected and permanently delete it", { skip: integrationSkip }, async () => {
    const admin = await makeAdmin();
    const room = await Room.create({
        name: "Main room",
        slug: "room:main"
    });
    const pendingQuestion = await Question.create({
        roomId: room._id,
        type: "text",
        text: "Move this question",
        status: "pending"
    });
    const alreadySelectedQuestion = await Question.create({
        roomId: room._id,
        type: "text",
        text: "Already selected",
        status: "reviewing"
    });
    const accessToken = jwt.sign(
        { _id: admin._id, sessionVersion: 0 },
        process.env.ACCESS_TOKEN_SECRET
    );
    const authorized = request(app);
    const allQuestionsUrl = "/api/v1/admin/questions";
    const selectedQuestionsUrl = "/api/v1/admin/questions/selected";

    const initialAll = await authorized
        .get(allQuestionsUrl)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    const initialSelected = await authorized
        .get(selectedQuestionsUrl)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.deepEqual(initialAll.body.data.map(({ id }) => id), [
        pendingQuestion._id.toString()
    ]);
    assert.deepEqual(initialSelected.body.data.map(({ id }) => id), [
        alreadySelectedQuestion._id.toString()
    ]);

    const moved = await authorized
        .patch(`${allQuestionsUrl}/${pendingQuestion._id}/select`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.equal(moved.body.data.status, "reviewing");

    const afterMoveAll = await authorized
        .get(allQuestionsUrl)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    const afterMoveSelected = await authorized
        .get(selectedQuestionsUrl)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.equal(afterMoveAll.body.data.length, 0);
    assert.deepEqual(
        afterMoveSelected.body.data.map(({ id }) => id).sort(),
        [pendingQuestion._id.toString(), alreadySelectedQuestion._id.toString()].sort()
    );

    await authorized
        .patch(`${allQuestionsUrl}/${pendingQuestion._id}/select`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

    const deleted = await authorized
        .delete(`${allQuestionsUrl}/${pendingQuestion._id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.equal(deleted.body.data.id, pendingQuestion._id.toString());

    const deletedDocument = await Question.findById(pendingQuestion._id);
    assert.equal(deletedDocument, null);
    const finalSelected = await authorized
        .get(selectedQuestionsUrl)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);
    assert.deepEqual(
        finalSelected.body.data.map(({ id }) => id),
        [alreadySelectedQuestion._id.toString()]
    );
});

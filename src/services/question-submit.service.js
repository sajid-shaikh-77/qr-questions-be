import { Question } from "../models/question.model.js";
import { Room } from "../models/room.model.js";
import { ApiError } from "../utils/apiErrorHandler.js";
import { serializeQuestion } from "./question.service.js";

export const submitQuestion = async ({ room: roomSlug, text, audio }) => {
    const room = await Room.findOne({ slug: roomSlug, active: true }).select("_id");
    if (!room) {
        throw new ApiError(404, "Room not found or inactive");
    }

    const type = text && audio ? "mixed" : audio ? "audio" : "text";
    const question = await Question.create({
        roomId: room._id,
        type,
        text,
        audioUrl: audio
    });

    await question.populate({
        path: "roomId",
        select: "slug",
        model: Room
    });

    return serializeQuestion(question);
};

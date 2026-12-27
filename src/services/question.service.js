import { Question } from "../models/question.model.js";
import { Room } from "../models/room.model.js";
import { ApiError } from "../utils/apiErrorHandler.js";

const questionFields = "_id roomId text audioUrl createdAt status";
const roomPopulation = { path: "roomId", select: "slug", model: Room };

export const serializeQuestion = (question) => ({
    id: String(question._id),
    room: question.roomId?.slug ?? null,
    text: question.text ?? null,
    audio: question.audioUrl ?? null,
    createdAt: question.createdAt instanceof Date
        ? question.createdAt.toISOString()
        : question.createdAt ?? null,
    status: question.status
});

export const getAllQuestions = async () => {
    const questions = await Question.find({
        status: "pending",
        deletedAt: null
    })
        .select(questionFields)
        .sort({ createdAt: -1 })
        .populate(roomPopulation)
        .lean();

    return questions.map(serializeQuestion);
};

export const getSelectedQuestions = async () => {
    const questions = await Question.find({
        status: "reviewing",
        deletedAt: null
    })
        .select(questionFields)
        .sort({ createdAt: -1 })
        .populate(roomPopulation)
        .lean();

    return questions.map(serializeQuestion);
};

export const getQuestionById = async (questionId) => {
    const question = await Question.findOne({
        _id: questionId,
        deletedAt: null
    })
        .select(questionFields)
        .populate(roomPopulation)
        .lean();

    return question ? serializeQuestion(question) : null;
};

export const moveQuestionToSelected = async (questionId) => {
    const question = await Question.findOneAndUpdate(
        {
            _id: questionId,
            status: "pending",
            deletedAt: null
        },
        { $set: { status: "reviewing" } },
        { returnDocument: "after" }
    )
        .select(questionFields)
        .populate(roomPopulation)
        .lean();

    if (question) {
        return serializeQuestion(question);
    }

    const currentQuestion = await Question.findOne({
        _id: questionId,
        deletedAt: null
    }).select("status");

    if (!currentQuestion) {
        return null;
    }

    if (currentQuestion.status === "reviewing") {
        return getQuestionById(questionId);
    }

    throw new ApiError(409, "Only pending questions can be selected");
};

export const deleteQuestion = async (questionId) => {
    const question = await Question.findOneAndUpdate(
        { _id: questionId, deletedAt: null },
        { $set: { deletedAt: new Date() } },
        { returnDocument: "after" }
    )
        .select("_id")
        .lean();

    return question ? { id: String(question._id) } : null;
};

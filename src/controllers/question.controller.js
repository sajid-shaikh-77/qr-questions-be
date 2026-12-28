import mongoose from "mongoose";
import { ApiError } from "../utils/apiErrorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import * as questionService from "../services/question.service.js";

export const getAllQuestions = asyncHandler(async (req, res) => {
    const questions = await questionService.getAllQuestions();
    return res.status(200).json({
        success: true,
        data: questions,
        message: "Questions fetched successfully"
    });
});

export const getSelectedQuestions = asyncHandler(async (req, res) => {
    const questions = await questionService.getSelectedQuestions();
    return res.status(200).json({
        success: true,
        data: questions,
        message: "Selected questions fetched successfully"
    });
});

export const getQuestionById = asyncHandler(async (req, res) => {
    const { questionId } = req.params;
    if (!mongoose.isValidObjectId(questionId)) {
        throw new ApiError(400, "Invalid question ID");
    }

    const question = await questionService.getQuestionById(questionId);
    if (!question) {
        throw new ApiError(404, "Question not found");
    }

    return res.status(200).json({
        success: true,
        data: question,
        message: "Question fetched successfully"
    });
});

export const moveQuestionToSelected = asyncHandler(async (req, res) => {
    const { questionId } = req.params;
    if (!mongoose.isValidObjectId(questionId)) {
        throw new ApiError(400, "Invalid question ID");
    }

    const question = await questionService.moveQuestionToSelected(questionId);
    if (!question) {
        throw new ApiError(404, "Question not found");
    }

    return res.status(200).json({
        success: true,
        data: question,
        message: "Question moved to selected questions"
    });
});

export const deleteQuestion = asyncHandler(async (req, res) => {
    const { questionId } = req.params;
    if (!mongoose.isValidObjectId(questionId)) {
        throw new ApiError(400, "Invalid question ID");
    }

    const result = await questionService.deleteQuestion(questionId);
    if (!result) {
        throw new ApiError(404, "Question not found");
    }

    return res.status(200).json({
        success: true,
        data: result,
        message: "Question deleted successfully"
    });
});

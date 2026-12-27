import { ApiError } from "../utils/apiErrorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { submitQuestion } from "../services/question-submit.service.js";
import { submitQuestionSchema } from "../validators/question.validator.js";

export const createQuestionSubmissionController = ({
    questionSubmitService = submitQuestion
} = {}) => asyncHandler(async (req, res) => {
    const result = submitQuestionSchema.safeParse(req.body);
    if (!result.success) {
        const errors = result.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message
        }));
        throw new ApiError(400, "Invalid question", errors);
    }

    const question = await questionSubmitService(result.data);
    return res.status(201).json({
        success: true,
        data: question,
        message: "Question submitted successfully"
    });
});

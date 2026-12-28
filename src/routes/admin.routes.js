import { Router } from "express";
import {
    changeAdminPassword,
    loginAdmin,
    registerAdmin
} from "../controllers/admin.controller.js";
import {
    deleteQuestion,
    getAllQuestions,
    getQuestionById,
    getSelectedQuestions,
    moveQuestionToSelected
} from "../controllers/question.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.route("/register").post(registerAdmin)
router.route("/login").post(loginAdmin)
router.route("/change-password").post(verifyJWT, changeAdminPassword)
router.route("/questions").get(verifyJWT, getAllQuestions)
router.route("/questions/selected").get(verifyJWT, getSelectedQuestions)
router.route("/questions/:questionId/select").patch(verifyJWT, moveQuestionToSelected)
router.route("/questions/:questionId").get(verifyJWT, getQuestionById)
router.route("/questions/:questionId").delete(verifyJWT, deleteQuestion)



export default router
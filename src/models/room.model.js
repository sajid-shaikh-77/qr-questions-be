import mongoose from "mongoose";

const roomSchema = mongoose.Schema(
    {
        name: String,

        slug: {
            type: String,
            unique: true
        },

        active: {
            type: Boolean,
            default: true
        }
    },
    {
        timestamps: true
    }
);
// Preserve the collection created by the original "model" registration.
export const Room = mongoose.model("Room", roomSchema, "models");
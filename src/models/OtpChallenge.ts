import mongoose, { Schema } from "mongoose";

/** The code we texted to one phone. Only a keyed hash of it is stored, and MongoDB deletes it by itself after it expires. */
const OtpChallengeSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    /** Wrong guesses so far (the code is thrown away after too many). */
    attempts: { type: Number, default: 0 },
    sentAt: { type: Date, required: true },
  },
  { timestamps: false }
);
OtpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpChallenge = mongoose.models.OtpChallenge || mongoose.model("OtpChallenge", OtpChallengeSchema);

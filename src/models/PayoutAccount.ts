import mongoose, { Schema } from "mongoose";

/**
 * Where a shop's (or solo barber's) money is sent. The Razorpay "linked account" is created and KYC-verified in the
 * Razorpay dashboard by the platform admin, who then records its id here. The owner can only switch online payments on or off.
 */
const PayoutAccountSchema = new Schema(
  {
    ownerType: { type: String, enum: ["BARBER", "SHOP"], required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    /** Razorpay linked account id, "acc_..." */
    razorpayAccountId: { type: String, trim: true, match: /^acc_[A-Za-z0-9]{6,40}$/ },
    status: { type: String, enum: ["PENDING", "ACTIVE", "SUSPENDED"], default: "PENDING" },
    /** The owner's own switch. Online payments need status ACTIVE and this on. */
    acceptOnline: { type: Boolean, default: false },
    /** Per-owner commission in basis points (300 = 3%). Unset = the platform default. */
    commissionBps: { type: Number, min: 0, max: 5000 },
    note: { type: String, maxlength: 200 },
  },
  { timestamps: true }
);
PayoutAccountSchema.index({ ownerType: 1, ownerId: 1 }, { unique: true });
PayoutAccountSchema.index({ razorpayAccountId: 1 }, { unique: true, sparse: true });

export const PayoutAccount = mongoose.models.PayoutAccount || mongoose.model("PayoutAccount", PayoutAccountSchema);

import mongoose, { Schema, Document } from "mongoose";

/**
 * A customer of the customer app: one per verified mobile number. (The older `Customer` records are one per barber and
 * need no login; this is the person's own account that spans every shop.)
 */
export interface ICustomerAccount extends Document {
  phone: string; // 10 digits
  name: string;
  /** Bumped on logout so the session cookie stops working everywhere. */
  tokenVersion: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerAccountSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true, match: /^\d{10}$/ },
    name: { type: String, trim: true, maxlength: 80, default: "" },
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

export const CustomerAccount = mongoose.models.CustomerAccount || mongoose.model<ICustomerAccount>("CustomerAccount", CustomerAccountSchema);

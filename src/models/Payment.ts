import mongoose, { Schema, Document } from "mongoose";

export type PaymentStatus = "CREATED" | "PAID" | "FAILED" | "EXPIRED";
export type RefundStatus = "NONE" | "PENDING" | "DONE" | "FAILED";

/**
 * One online payment for one booking. Created when the customer starts paying (the seat is held then), moved to PAID when
 * the gateway confirms it (the booking is created then), and never deleted: it is the record of where the money went.
 */
export interface IPayment extends Document {
  orderId: string;
  paymentId?: string;
  status: PaymentStatus;
  slotId: mongoose.Types.ObjectId;
  barberId: mongoose.Types.ObjectId;
  ownerType: "BARBER" | "SHOP";
  ownerId: mongoose.Types.ObjectId;
  accountId: string;
  customerAccountId: mongoose.Types.ObjectId;
  customerName: string;
  phone: string;
  serviceId: mongoose.Types.ObjectId;
  serviceName: string;
  serviceDuration: number;
  amountPaise: number;
  commissionPaise: number;
  shopPaise: number;
  commissionBps: number;
  currency: "INR";
  bookingId?: mongoose.Types.ObjectId;
  /** The seat is held until this time; after it the seat is given back unless the payment already arrived. */
  expiresAt: Date;
  refundStatus: RefundStatus;
  refundId?: string;
  refundedPaise?: number;
  refundReason?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String },
    status: { type: String, enum: ["CREATED", "PAID", "FAILED", "EXPIRED"], default: "CREATED" },
    slotId: { type: Schema.Types.ObjectId, required: true },
    barberId: { type: Schema.Types.ObjectId, required: true },
    ownerType: { type: String, enum: ["BARBER", "SHOP"], required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    accountId: { type: String, required: true },
    customerAccountId: { type: Schema.Types.ObjectId, required: true, index: true },
    customerName: { type: String, required: true },
    phone: { type: String, required: true },
    serviceId: { type: Schema.Types.ObjectId, required: true },
    serviceName: { type: String, required: true },
    serviceDuration: { type: Number, required: true },
    amountPaise: { type: Number, required: true },
    commissionPaise: { type: Number, required: true },
    shopPaise: { type: Number, required: true },
    commissionBps: { type: Number, required: true },
    currency: { type: String, enum: ["INR"], default: "INR" },
    bookingId: { type: Schema.Types.ObjectId },
    expiresAt: { type: Date, required: true },
    refundStatus: { type: String, enum: ["NONE", "PENDING", "DONE", "FAILED"], default: "NONE" },
    refundId: { type: String },
    refundedPaise: { type: Number },
    refundReason: { type: String, maxlength: 120 },
    paidAt: { type: Date },
  },
  { timestamps: true }
);
PaymentSchema.index({ paymentId: 1 }, { unique: true, sparse: true });
PaymentSchema.index({ bookingId: 1 }, { sparse: true });
PaymentSchema.index({ status: 1, expiresAt: 1 }); // the sweep for abandoned payments
PaymentSchema.index({ refundStatus: 1, status: 1 }); // retrying refunds that failed
PaymentSchema.index({ ownerType: 1, ownerId: 1, createdAt: -1 }); // an owner's earnings list
PaymentSchema.index({ createdAt: -1 }); // admin list

export const Payment = mongoose.models.Payment || mongoose.model<IPayment>("Payment", PaymentSchema);

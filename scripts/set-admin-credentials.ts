import mongoose from "mongoose";
import { User } from "../src/models/User";
import { hashPassword } from "../src/lib/password";
import { requireMongoUri } from "./env";

/**
 * Changes the login email and password of an EXISTING admin account.
 *
 *   ADMIN_EMAIL='you@example.com' ADMIN_PASSWORD='a-long-private-password' npx tsx scripts/set-admin-credentials.ts
 *   (add ADMIN_CURRENT='<code or email>' when the database has more than one admin)
 *
 * Nothing secret is stored in this file. The database comes from MONGODB_URI (.env.local), the host is printed before anything is
 * changed, and the password is never printed. Every active session of that admin is signed out. The old login code still works,
 * and the new email can be used in the same "Barber Code or Email" box.
 */
async function main() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  const current = (process.env.ADMIN_CURRENT || "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error("Set ADMIN_EMAIL to a valid email address.");
    process.exit(1);
  }
  if (password.length < 10) {
    console.error("Set ADMIN_PASSWORD to a private password of at least 10 characters.");
    process.exit(1);
  }

  const uri = requireMongoUri();
  console.log(`Database: ${new URL(uri).host}`);
  await mongoose.connect(uri);

  const admins = await User.find({ role: "ADMIN" });
  if (admins.length === 0) {
    console.error("No admin account exists in this database. Create one with scripts/create-admin.ts instead.");
    process.exit(1);
  }

  let admin = admins.length === 1 ? admins[0] : null;
  if (current) admin = admins.find((a) => a.barberCode === current || a.email === current) ?? null;
  if (!admin) {
    console.error(`There are ${admins.length} admins (${admins.map((a) => a.barberCode).join(", ")}). Set ADMIN_CURRENT to the code or email of the one to change.`);
    process.exit(1);
  }

  const taken = await User.findOne({ email, _id: { $ne: admin._id } }).select("_id");
  if (taken) {
    console.error("That email already belongs to another account. Nothing was changed.");
    process.exit(1);
  }

  admin.email = email;
  admin.passwordHash = await hashPassword(password);
  admin.tokenVersion = (admin.tokenVersion || 0) + 1; // signs out every existing session
  await admin.save();

  console.log(`\n✅ Admin "${admin.name}" (code: ${admin.barberCode}) now logs in with ${email} and the new password.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});

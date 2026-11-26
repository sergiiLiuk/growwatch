/**
 * Create a superuser on a fresh database, or promote an existing account.
 * When the email already exists, its password is NOT changed.
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/create-superuser.ts you@example.com "long-password"
 */
import mongoose from 'mongoose';
import { connectDB } from '../src/db';
import { User } from '../src/models';
import { hashPassword } from '../src/auth';

async function main() {
    const [emailArg, password] = process.argv.slice(2);
    if (!emailArg || !password || password.length < 8) {
        console.error('Usage: npx ts-node scripts/create-superuser.ts <email> <password>   (password ≥ 8 chars)');
        process.exit(1);
    }
    const email = emailArg.trim().toLowerCase();
    await connectDB();
    const existing = await User.findOne({ email });
    if (existing) {
        existing.role = 'superuser';
        existing.subscriptionTier = 'pro';
        existing.emailVerified = true;
        await existing.save();
        console.log(`⬆️  Promoted existing user ${email} to superuser (password unchanged)`);
    } else {
        await User.create({ email, passwordHash: await hashPassword(password), role: 'superuser', subscriptionTier: 'pro', emailVerified: true });
        console.log(`✅ Created superuser ${email}`);
    }
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});

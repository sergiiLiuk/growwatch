/**
 * Wipe all collections from the configured MongoDB. Destructive — requires --yes.
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/clear-db.ts --yes
 *
 * Targets whichever MONGODB_URI is in your .env. Verify before running.
 */
import { connectDB } from '../src/db';
import { User, Plant } from '../src/models';
import mongoose from 'mongoose';

async function main() {
    const confirmed = process.argv.includes('--yes');

    const uri = process.env.MONGODB_URI || '<no MONGODB_URI set>';
    const dbName = uri.replace(/^.*\//, '').replace(/\?.*$/, '');
    console.log(`🗄️  Target database: ${dbName}`);
    console.log(`   URI: ${uri.replace(/\/\/[^:]+:[^@]+@/, '//<creds-hidden>@')}`);

    if (!confirmed) {
        console.log('');
        console.log('⚠️  This will DELETE all users and plants.');
        console.log('   Re-run with --yes to confirm:');
        console.log('   npx ts-node scripts/clear-db.ts --yes');
        process.exit(1);
    }

    await connectDB();
    const [users, plants] = await Promise.all([
        User.deleteMany({}),
        Plant.deleteMany({}),
    ]);
    console.log(`🧹 Cleared:`);
    console.log(`     ${users.deletedCount}  users`);
    console.log(`     ${plants.deletedCount}  plants`);

    await mongoose.disconnect();
    console.log('✅ Done. Re-create the superuser with: npx ts-node scripts/create-superuser.ts <email> <password>');
    process.exit(0);
}

main().catch((err) => {
    console.error('❌ Failed to clear DB:', err);
    process.exit(1);
});

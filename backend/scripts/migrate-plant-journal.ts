/**
 * One-off data migration for the plant-journal refactor. Idempotent.
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/migrate-plant-journal.ts --dry-run
 *   npx ts-node scripts/migrate-plant-journal.ts
 *
 * Targets MONGODB_URI. For production, set it first:
 *   $env:MONGODB_URI="<railway-mongo-uri>"
 */
import mongoose from 'mongoose';
import { connectDB } from '../src/db';
import { migratePlantJournal } from '../src/migrations/plantJournal';

async function main() {
    const dryRun = process.argv.includes('--dry-run');
    const uri = process.env.MONGODB_URI || '<default local>';
    console.log(`🗄️  Target: ${uri.replace(/\/\/[^:]+:[^@]+@/, '//<creds-hidden>@')}`);
    console.log(dryRun ? '🔍 Dry run — no changes will be written' : '✍️  Applying changes');
    // A dry run must not create indexes (autoIndex would on connect).
    await connectDB({ autoIndex: !dryRun, autoCreate: !dryRun });
    const report = await migratePlantJournal({ dryRun });
    console.log(`   archivedAt backfilled:      ${report.archivedAtBackfilled}`);
    console.log(`   plants with dailyLightHours: ${report.plantFieldsUnset}`);
    console.log(`   settings with removed fields: ${report.settingsFieldsUnset}`);
    console.log(`   legacy Copenhagen locations:  ${report.legacyLocationsCleared}`);
    console.log(`   collections to drop:        ${report.droppedCollections.join(', ') || '—'}`);
    console.log(`   reminders given 08:00:       ${report.remindersTimeDefaulted}`);
    console.log(`   reminders changed (time or due): ${report.remindersRecomputed}`);
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});

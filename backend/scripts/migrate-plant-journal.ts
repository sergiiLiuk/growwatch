/**
 * One-off data migration for the plant-journal refactor. Idempotent.
 * The implementation lives in src/cli/migratePlantJournal.ts (also compiled for Railway).
 *
 * Usage:
 *   cd backend
 *   npx ts-node scripts/migrate-plant-journal.ts --dry-run
 *   npx ts-node scripts/migrate-plant-journal.ts
 *
 * Targets MONGODB_URI. For production, set it first:
 *   $env:MONGODB_URI="<railway-mongo-uri>"
 */
import '../src/cli/migratePlantJournal';

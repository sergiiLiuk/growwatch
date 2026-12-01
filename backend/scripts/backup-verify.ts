/**
 * Backup verification, used by .github/workflows/backup.yml.
 *   --save-live <file>  count the live database (MONGODB_URI) right after the dump and save the counts.
 *   (default)           count the restored copy (RESTORED_URI, database name from the saved file; counts file in
 *                       LIVE_COUNTS_FILE) and compare. Exits 1 on any failed check.
 * Never prints URIs or the database name; success lines carry no numbers.
 */
import fs from 'fs';
import mongoose from 'mongoose';
import { VERIFIED_COLLECTIONS, compareCounts, formatCheck, Counts } from '../src/ops/backupVerify';

async function countAll(conn: mongoose.Connection): Promise<Counts> {
    const names = new Set((await conn.db!.listCollections().toArray()).map(c => c.name));
    const out: Counts = {};
    for (const name of VERIFIED_COLLECTIONS) {
        out[name] = names.has(name) ? await conn.db!.collection(name).countDocuments() : null;
    }
    return out;
}

async function saveLive(file: string) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is required');
    const conn = await mongoose.createConnection(uri).asPromise();
    try {
        const counts = await countAll(conn);
        fs.writeFileSync(file, JSON.stringify({ dbName: conn.db!.databaseName, counts }));
        console.log('Saved live counts');
    } finally {
        await conn.close();
    }
}

async function verify() {
    const file = process.env.LIVE_COUNTS_FILE;
    const restoredUri = process.env.RESTORED_URI;
    if (!file || !restoredUri) throw new Error('LIVE_COUNTS_FILE and RESTORED_URI are required');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { dbName: string; counts: Counts };
    const conn = await mongoose.createConnection(restoredUri, { dbName: saved.dbName }).asPromise();
    try {
        const checks = compareCounts(saved.counts, await countAll(conn));
        for (const c of checks) console.log(formatCheck(c));
        if (checks.some(c => !c.ok)) process.exitCode = 1;
    } finally {
        await conn.close();
    }
}

async function main() {
    const i = process.argv.indexOf('--save-live');
    if (i !== -1) {
        const file = process.argv[i + 1];
        if (!file) throw new Error('--save-live needs a file path');
        await saveLive(file);
    } else {
        await verify();
    }
}

main().catch(err => {
    console.error('backup verify failed:', err?.message ?? err);
    process.exit(1);
});

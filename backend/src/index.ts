import 'dotenv/config';
import express, { Express, Request, Response } from 'express';
import { ApolloServer } from 'apollo-server-express';
import { createServer } from 'http';
import { buildSchema } from './graphql/schema';
import { setLlmProvider } from './modules/ai/resolvers';
import { StubLlmProvider } from './services/smartTip';
import { ClaudeLlmProvider } from './services/claudeLlmProvider';
import { startSmartTipScheduler } from './services/smartTipScheduler';
import { configurePush } from './services/pushSender';
import { startReminderScheduler, maybeTickFromRequest } from './services/reminderScheduler';
import { connectDB } from './db';
import { User } from './models';
import { verifyToken, signToken } from './auth';
import { OAuth2Client } from 'google-auth-library';
import { authLimiter } from './security/rateLimit';
import { allowedOrigins } from './security/cors';
import { clientIp } from './security/clientIp';
import { featuresFor } from './plans';
import { touchLastActive } from './lastActive';
import mongoose from 'mongoose';
import * as Sentry from '@sentry/node';
import { healthStatus } from './health';
import { initMonitoring, monitoringPlugin, reportError, monitoringEnabled } from './monitoring';

const PORT = Number(process.env.PORT) || 4000;

// In-process throttle for last-activity writes (userId -> last attempt in ms); the DB filter still enforces 24 h.
const lastTouched = new Map<string, number>();

async function startServer() {
    initMonitoring();
    await connectDB();

    // The "demo" role was removed (2026-12-05): any remaining demo account becomes an ordinary user, data kept. No-op once done.
    try {
        const { modifiedCount } = await User.collection.updateMany({ role: 'demo' }, { $set: { role: 'user' } });
        if (modifiedCount) console.log(`Turned ${modifiedCount} demo account(s) into ordinary users`);
    } catch (err) {
        console.error('Converting demo accounts failed:', err);
    }

    // ─── Smart tips: choose provider + start scheduler ─────────────────────
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (apiKey) {
        setLlmProvider(new ClaudeLlmProvider({ apiKey }));
        console.log(`✨ Smart tips using Claude (claude-haiku-4-5)`);
    } else {
        setLlmProvider(new StubLlmProvider());
        console.log('✨ Smart tips using stub provider (set ANTHROPIC_API_KEY for Claude)');
    }
    startSmartTipScheduler();

    // ─── Reminders: push sender + hourly scheduler ─────────────────────────
    if (configurePush()) {
        console.log('🔔 Web Push configured');
    }
    startReminderScheduler();

    const app: Express = express();
    // Trust only Railway's own edge hop, so req.ip for direct traffic is the real connecting address.
    // Traffic via the Vercel proxy is resolved separately by clientIp() using PROXY_SECRET.
    app.set('trust proxy', 1);
    const httpServer = createServer(app);

    app.use(express.json());

    // ─── Health check ─────────────────────────────────────────────────────────
    app.get('/health', (_req: Request, res: Response) => {
        const { code, body } = healthStatus(mongoose.connection.readyState);
        res.status(code).json(body);
    });

    // ─── External cron ping ──────────────────────────────────────────────────
    // External cron (cron-job.org etc.) hits this every ~10 min to wake the
    // dyno and drive the reminder scheduler. Requires CRON_SECRET to match.
    // GET so it's trivial to set up in any cron service.
    app.get('/api/cron/tick', (req: Request, res: Response) => {
        const expected = process.env.CRON_SECRET;
        if (!expected) {
            res.status(503).json({ error: 'CRON_SECRET not configured' });
            return;
        }
        const supplied = req.header('x-cron-secret') ?? req.query.secret;
        if (supplied !== expected) {
            res.status(401).json({ error: 'Unauthorized' });
            return;
        }
        maybeTickFromRequest();
        res.json({ status: 'ok', triggered: true });
    });

    // ─── Google Sign-In ──────────────────────────────────────────────────────
    // Accepts a Google ID token from the GSI button on the frontend, verifies
    // it against Google's public keys, then either finds the existing user (by
    // googleId or email) or creates a new one and returns a GrowWatch JWT.
    // Email is treated as verified because Google has verified it for us.
    const googleClient = process.env.GOOGLE_CLIENT_ID
        ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
        : null;
    console.log(`[boot] Google sign-in: ${googleClient ? 'configured' : 'NOT configured (set GOOGLE_CLIENT_ID)'}`);


    app.post('/auth/google', async (req: Request, res: Response) => {
        try {
            if (!authLimiter.hit(`google:${clientIp(req)}`)) {
                res.status(429).json({ error: 'auth.tooManyAttempts' });
                return;
            }
            if (!googleClient) {
                res.status(503).json({ error: 'Google sign-in is not configured' });
                return;
            }
            const credential = (req.body?.credential ?? '') as string;
            if (!credential) {
                res.status(400).json({ error: 'Missing credential' });
                return;
            }
            const ticket = await googleClient.verifyIdToken({
                idToken: credential,
                audience: process.env.GOOGLE_CLIENT_ID,
            });
            const payload = ticket.getPayload();
            if (!payload?.sub || !payload.email) {
                res.status(401).json({ error: 'Invalid Google token' });
                return;
            }
            const email = payload.email.toLowerCase();
            const googleId = payload.sub;

            // Find by googleId first, then fall back to email (so existing
            // password accounts get linked on first Google sign-in).
            let user = await User.findOne({ googleId });
            let isNewUser = false;
            if (!user) {
                user = await User.findOne({ email });
                if (user) {
                    user.googleId = googleId;
                    if (!user.emailVerified) user.emailVerified = true;
                    await user.save();
                } else {
                    user = await User.create({
                        email,
                        passwordHash: '',
                        googleId,
                        role: 'user',
                        subscriptionTier: 'free',
                        emailVerified: true,
                    });
                    isNewUser = true;
                }
            }

            const token = signToken({ userId: user._id.toString(), email: user.email, role: user.role });
            await touchLastActive(user._id.toString()).catch(err => console.error('touchLastActive failed:', err));
            res.json({
                token,
                email: user.email,
                role: user.role,
                userId: user._id.toString(),
                subscriptionTier: user.subscriptionTier ?? 'free',
                emailVerified: user.emailVerified ?? true,
                features: featuresFor(user),
                isNewUser,
            });
        } catch (err: any) {
            console.error('Google sign-in failed:', err?.message ?? err);
            res.status(401).json({ error: 'Google sign-in failed' });
        }
    });

    // ─── GraphQL ──────────────────────────────────────────────────────────────
    const schema = buildSchema();

    const apolloServer = new ApolloServer({
        schema,
        // The web app never sends persisted queries; with them on and no bounded
        // cache, anyone could fill server memory by registering queries.
        persistedQueries: false,
        cache: 'bounded',
        plugins: [monitoringPlugin()],
        context: ({ req }: { req: Request }) => {
            const authHeader = req.headers.authorization;
            if (!authHeader?.startsWith('Bearer ')) return { user: null, ip: clientIp(req) };
            try {
                const user = verifyToken(authHeader.slice(7));
                // Authenticated traffic also drives the reminder scheduler — keeps
                // pushes flowing on hosts that sleep the dyno between requests.
                // Internally debounced to once per 10 min; effectively free.
                maybeTickFromRequest();
                const nowMs = Date.now();
                if (nowMs - (lastTouched.get(user.userId) ?? 0) >= 60 * 60 * 1000) {
                    lastTouched.set(user.userId, nowMs);
                    touchLastActive(user.userId).catch(err => console.error('touchLastActive failed:', err));
                }
                return { user, ip: clientIp(req) };
            } catch {
                return { user: null, ip: clientIp(req) };
            }
        },
    });
    await apolloServer.start();
    apolloServer.applyMiddleware({ app: app as any, path: '/graphql', cors: { origin: allowedOrigins(), credentials: true } });

    if (monitoringEnabled()) Sentry.setupExpressErrorHandler(app);

    // ─── Start ────────────────────────────────────────────────────────────────
    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 Server running on port ${PORT}`);
        console.log(`📊 GraphQL:  http://localhost:${PORT}/graphql`);
        console.log(`❤️  Health:   http://localhost:${PORT}/health`);
    });
}

startServer().catch(async (err) => {
    console.error('❌ Failed to start server:', err);
    reportError(err, { source: 'startup' });
    if (monitoringEnabled()) await Sentry.flush(2000);
    process.exit(1);
});

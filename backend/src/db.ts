import mongoose from 'mongoose';
import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/smart-greenhouse';

export async function connectDB(opts: { autoIndex?: boolean; autoCreate?: boolean } = {}) {
    try {
        const connectOpts: mongoose.ConnectOptions = {};
        if (opts.autoIndex !== undefined) connectOpts.autoIndex = opts.autoIndex;
        if (opts.autoCreate !== undefined) connectOpts.autoCreate = opts.autoCreate;
        await mongoose.connect(MONGODB_URI, connectOpts);
        console.log('✅ MongoDB connected');
    } catch (error) {
        console.error('❌ MongoDB connection error:', error);
        process.exit(1);
    }
}

export default mongoose;

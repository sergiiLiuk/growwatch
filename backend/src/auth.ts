import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
    if (env.JWT_SECRET) return env.JWT_SECRET;
    if (env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set in production');
    return 'growwatch-dev-secret-change-in-prod';
}

const JWT_SECRET = resolveJwtSecret();

export interface JwtPayload {
    userId: string;
    email: string;
    role: string;
}

export const signToken = (payload: JwtPayload): string =>
    jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });

export const verifyToken = (token: string): JwtPayload =>
    jwt.verify(token, JWT_SECRET) as JwtPayload;

export const hashPassword = (password: string): Promise<string> =>
    bcrypt.hash(password, 12);

export const verifyPassword = (password: string, hash: string): Promise<boolean> =>
    bcrypt.compare(password, hash);

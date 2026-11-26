// Native shells (Capacitor) and local dev always need access.
const DEFAULT_ORIGINS = ['http://localhost:4200', 'http://localhost', 'https://localhost', 'capacitor://localhost'];

export function allowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
    const fromEnv = (env.CORS_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set([...fromEnv, ...DEFAULT_ORIGINS])];
}

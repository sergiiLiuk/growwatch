import { graphql, ExecutionResult } from 'graphql';
import { buildSchema } from '../src/graphql/schema';
import { User } from '../src/models';

const schema = buildSchema();

export interface TestUser { userId: string; email: string; role: string }

export async function exec(
    source: string,
    variables: Record<string, unknown> = {},
    user: TestUser | null = null,
    ip = '127.0.0.1',
): Promise<ExecutionResult<any>> {
    return graphql({ schema, source, variableValues: variables, contextValue: { user, ip } });
}

export async function createUser(email: string, role: 'user' | 'superuser' = 'user'): Promise<TestUser> {
    const u = await User.create({ email, passwordHash: 'x', role, subscriptionTier: 'free', emailVerified: true });
    return { userId: u._id.toString(), email, role };
}

export function firstError(res: ExecutionResult<any>): string | undefined {
    return res.errors?.[0]?.message;
}

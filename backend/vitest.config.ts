import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['test/**/*.test.ts'],
        setupFiles: ['./test/setup.ts'],
        testTimeout: 30_000,
        hookTimeout: 120_000,
        fileParallelism: false,
        // graphql ships both CJS and ESM builds; inlining makes every consumer
        // (incl. @graphql-tools, apollo) share one instance.
        server: { deps: { inline: [/graphql/] } },
    },
});

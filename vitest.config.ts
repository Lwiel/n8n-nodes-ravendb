import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		server: { deps: { external: [/node_modules\/n8n-workflow/] } },
		projects: [
			{
				test: {
					name: 'unit',
					include: ['test/unit/**/*.test.ts'],
				},
			},
			{
				test: {
					name: 'contract',
					include: ['test/contract/**/*.test.ts'],
					globalSetup: ['test/contract/globalSetup.ts'],
					testTimeout: 30_000,
					hookTimeout: 60_000,
				},
			},
			{
				test: {
					name: 'e2e',
					include: ['test/e2e/**/*.test.ts'],
					globalSetup: ['test/e2e/globalSetup.ts'],
					testTimeout: 180_000,
					hookTimeout: 180_000,
					poolOptions: { forks: { singleFork: true } },
				},
			},
		],
	},
});

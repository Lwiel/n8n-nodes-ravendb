import type { RavenDbTestEnvironment } from './environment';

declare module 'vitest' {
	export interface ProvidedContext {
		ravendb: RavenDbTestEnvironment;
		database: string;
		n8nVersion: string;
	}
}

export {};

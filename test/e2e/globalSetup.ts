import type { TestProject } from 'vitest/node';

import '../support/providedContext';
import { loadRavenDbTestEnvironment } from '../support/environment';
import { createDatabase, deleteDatabase } from '../support/ravenDbHttp';
import { n8nVersion, restartN8nWithCurrentBuild } from './n8n';

export default async function setup(project: TestProject) {
	const environment = loadRavenDbTestEnvironment();
	const database = `n8n-e2e-${Date.now()}`;

	await restartN8nWithCurrentBuild();
	project.provide('n8nVersion', await n8nVersion());
	await createDatabase(environment, database);
	project.provide('ravendb', environment);
	project.provide('database', database);

	return async () => await deleteDatabase(environment, database);
}

import type { TestProject } from 'vitest/node';

import '../support/providedContext';
import { loadRavenDbTestEnvironment } from '../support/environment';
import { createDatabase, deleteDatabase } from '../support/ravenDbHttp';

export default async function setup(project: TestProject) {
	const environment = loadRavenDbTestEnvironment();
	const database = `n8n-contract-${Date.now()}`;

	await createDatabase(environment, database);
	project.provide('ravendb', environment);
	project.provide('database', database);

	return async () => await deleteDatabase(environment, database);
}

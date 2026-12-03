import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRavenDbHttp } from '../support/ravenDbHttp';
import { executeWorkflow, importCredential, nodeError, nodeOutput } from './n8n';
import { credentialFixture, ravenDbWorkflow } from './workflows';

const environment = inject('ravendb');
const database = inject('database');
const http = createRavenDbHttp(environment);

const mtls = {
	serverUrl: environment.internalUrl,
	useMtls: true,
	caCertificate: environment.ca,
	clientCertificate: environment.clientCertificate,
	clientPrivateKey: environment.clientKey,
	privateKeyPassphrase: '',
};

const trusted = credentialFixture('RavenDB e2e', mtls);
const passphrase = credentialFixture('RavenDB e2e passphrase', {
	...mtls,
	clientPrivateKey: environment.clientEncryptedKey,
	privateKeyPassphrase: environment.clientKeyPassphrase,
});
const untrusted = credentialFixture('RavenDB e2e untrusted', {
	...mtls,
	clientCertificate: environment.untrustedCertificate,
	clientPrivateKey: environment.untrustedKey,
});

const documentPath = (id: string) =>
	`/databases/${encodeURIComponent(database)}/docs?id=${encodeURIComponent(id)}`;

beforeAll(async () => {
	for (const credential of [trusted, passphrase, untrusted]) {
		await importCredential(credential);
	}
});

afterAll(async () => await http.close());

describe('RavenDB node in n8n', () => {
	it('runs on n8n 2.19 or later, which passes agentOptions through to the TLS connection', () => {
		const [major, minor] = inject('n8nVersion').split('.').map(Number);

		expect(major > 2 || (major === 2 && minor >= 19)).toBe(true);
	});

	it('creates, reads, queries and deletes a document over mTLS', async () => {
		const id = 'people/1';
		const run = await executeWorkflow(
			ravenDbWorkflow('Document round trip', trusted, [
				{
					name: 'Create',
					parameters: {
						resource: 'document',
						operation: 'put',
						database,
						documentId: id,
						documentData: JSON.stringify({
							Name: 'Alice',
							'@metadata': { '@collection': 'People' },
						}),
					},
				},
				{
					name: 'Get',
					parameters: { resource: 'document', operation: 'get', database, documentId: id },
				},
				{
					name: 'Query',
					parameters: {
						resource: 'query',
						operation: 'run',
						database,
						query: 'from "People" where id() = $id',
						queryParameters: JSON.stringify({ id }),
					},
				},
				{
					name: 'Delete',
					parameters: { resource: 'document', operation: 'delete', database, documentId: id },
				},
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Create')).toEqual([{ Id: id, ChangeVector: expect.any(String) }]);
		expect(nodeOutput(run, 'Get')).toEqual([
			expect.objectContaining({
				Name: 'Alice',
				'@metadata': expect.objectContaining({ '@id': id }),
			}),
		]);
		expect(nodeOutput(run, 'Query')).toEqual([expect.objectContaining({ Name: 'Alice' })]);
		expect(nodeOutput(run, 'Delete')).toEqual([{ success: true, id }]);
		expect((await http.send('GET', documentPath(id))).status).toBe(404);
	});

	it('authenticates with a passphrase-protected private key', async () => {
		const id = 'people/2';
		await http.send('PUT', documentPath(id), {
			body: { Name: 'Bob', '@metadata': { '@collection': 'People' } },
		});

		const run = await executeWorkflow(
			ravenDbWorkflow('Passphrase key', passphrase, [
				{
					name: 'Get',
					parameters: { resource: 'document', operation: 'get', database, documentId: id },
				},
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Get')).toEqual([expect.objectContaining({ Name: 'Bob' })]);
	});

	it('fails with the RavenDB authentication message for a certificate the server does not know', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Untrusted certificate', untrusted, [
				{
					name: 'Get',
					parameters: { resource: 'document', operation: 'get', database, documentId: 'people/1' },
				},
			]),
		);

		expect(run.status).toBe('error');
		expect(JSON.stringify(nodeError(run, 'Get'))).toContain('is unknown to the server');
	});
});

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRavenDbHttp } from '../support/ravenDbHttp';
import {
	failoverCredential,
	passphraseCredential,
	pemCredential,
	pfxCredential,
	untrustedCredential,
} from './credentials';
import { executeWorkflow, importCredential, nodeError, nodeOutput } from './n8n';
import { n8nSendsClientCertificate } from './version';
import { credentialFixture, ravenDbWorkflow } from './workflows';

const environment = inject('ravendb');
const database = inject('database');
const http = createRavenDbHttp(environment);

const trusted = credentialFixture('RavenDB e2e', pemCredential);
const passphrase = credentialFixture('RavenDB e2e passphrase', passphraseCredential);
const pfx = credentialFixture('RavenDB e2e pfx', pfxCredential);
const untrusted = credentialFixture('RavenDB e2e untrusted', untrustedCredential);
const failover = credentialFixture('RavenDB e2e failover', failoverCredential);

const documentPath = (id: string) =>
	`/databases/${encodeURIComponent(database)}/docs?id=${encodeURIComponent(id)}`;

beforeAll(async () => {
	for (const credential of [trusted, passphrase, pfx, untrusted, failover]) {
		await importCredential(credential);
	}
});

afterAll(async () => await http.close());

describe.runIf(n8nSendsClientCertificate)('RavenDB node in n8n', () => {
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

	it.each([
		['a passphrase-protected private key', () => passphrase],
		['a Base64 PFX with a passphrase', () => pfx],
		['the second server URL when the first cannot be reached', () => failover],
	])('reads a document using %s', async (label, credential) => {
		const id = `people/${label.length}`;
		await http.send('PUT', documentPath(id), {
			body: { Name: 'Bob', '@metadata': { '@collection': 'People' } },
		});

		const run = await executeWorkflow(
			ravenDbWorkflow(`Read with ${label}`, credential(), [
				{
					name: 'Get',
					parameters: { resource: 'document', operation: 'get', database, documentId: id },
				},
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Get')).toEqual([expect.objectContaining({ Name: 'Bob' })]);
	});

	it('explains that the server does not recognize the client certificate', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Untrusted certificate', untrusted, [
				{
					name: 'Get',
					parameters: { resource: 'document', operation: 'get', database, documentId: 'people/1' },
				},
			]),
		);

		expect(run.status).toBe('error');
		expect(nodeError(run, 'Get')).toMatchObject({
			message: 'RavenDB does not recognize the client certificate',
			httpCode: '403',
		});
	});
});

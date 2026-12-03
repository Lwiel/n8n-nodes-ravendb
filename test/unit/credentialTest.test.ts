import type {
	ICredentialDataDecryptedObject,
	ICredentialsDecrypted,
	ICredentialTestFunctions,
	IDataObject,
} from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { ravenDbApiTest } from '../../nodes/RavenDb/transport/credentialTest';
import { networkError } from './helpers/executeFunctions';

interface LegacyRequest extends IDataObject {
	uri: string;
}

function credentialTest(data: IDataObject, respond: (request: LegacyRequest) => unknown) {
	const requests: LegacyRequest[] = [];
	const context = {
		helpers: {
			request: async (request: LegacyRequest) => {
				requests.push(request);
				return await respond(request);
			},
		},
	} as unknown as ICredentialTestFunctions;
	const credential: ICredentialsDecrypted = {
		id: '1',
		name: 'RavenDB',
		type: 'ravenDbApi',
		data: data as ICredentialDataDecryptedObject,
	};

	return { run: async () => await ravenDbApiTest.call(context, credential), requests };
}

const ok = { statusCode: 200, body: { Databases: ['Northwind'] } };

describe('ravenDbApiTest', () => {
	it('lists databases on every server URL with the client certificate attached', async () => {
		const { run, requests } = credentialTest(
			{
				serverUrl: 'https://a:8080/\nhttps://b:8080',
				useMtls: true,
				caCertificate: 'CA',
				clientCertificate: 'CERT',
				clientPrivateKey: 'KEY',
			},
			() => ok,
		);

		await expect(run()).resolves.toEqual({ status: 'OK', message: 'Connection successful' });
		expect(requests).toEqual([
			expect.objectContaining({
				method: 'GET',
				uri: 'https://a:8080/databases',
				qs: { namesOnly: true },
				simple: false,
				resolveWithFullResponse: true,
				agentOptions: { ca: 'CA', cert: 'CERT', key: 'KEY', passphrase: undefined },
			}),
			expect.objectContaining({ uri: 'https://b:8080/databases' }),
		]);
	});

	it('sends no agentOptions when mTLS is off', async () => {
		const { run, requests } = credentialTest({ serverUrl: 'http://a:8080' }, () => ok);

		await run();

		expect(requests[0]).not.toHaveProperty('agentOptions');
	});

	it('fails when the server does not know the certificate', async () => {
		const { run } = credentialTest({ serverUrl: 'https://a:8080', useMtls: true }, () => ({
			statusCode: 403,
			body: {
				Type: 'InvalidAuth',
				Message: "The supplied client certificate 'CN=x' is unknown to the server.",
			},
		}));

		await expect(run()).resolves.toEqual({
			status: 'Error',
			message: expect.stringMatching(
				/^https:\/\/a:8080: RavenDB does not recognize the client certificate\. /,
			),
		});
	});

	it('blames a TLS-ending proxy, not n8n, when RavenDB did not receive the client certificate', async () => {
		const { run } = credentialTest({ serverUrl: 'https://a:8080', useMtls: true }, () => ({
			statusCode: 403,
			body: {
				Type: 'InvalidAuth',
				Message:
					'This server requires client certificate for authentication, but none was provided by the client.',
			},
		}));

		const result = await run();

		expect(result.message).toContain('proxy or load balancer');
		expect(result.message).not.toContain('Upgrade n8n');
	});

	it('blames the CA certificate, not n8n, when the server certificate is not trusted', async () => {
		const { run } = credentialTest(
			{ serverUrl: 'https://a:8080', useMtls: true, caCertificate: 'CA' },
			() => {
				throw networkError('UNABLE_TO_VERIFY_LEAF_SIGNATURE');
			},
		);

		const result = await run();

		expect(result.message).toContain('does not verify the server certificate');
		expect(result.message).not.toContain('Upgrade n8n');
	});

	it('reports each URL that failed', async () => {
		const { run } = credentialTest(
			{ serverUrl: 'https://a:8080\nhttps://b:8080\nhttps://c:8080' },
			({ uri }) => {
				if (uri.startsWith('https://a')) throw networkError('ECONNREFUSED');
				if (uri.startsWith('https://b')) throw new Error('socket hang up');
				return ok;
			},
		);

		await expect(run()).resolves.toEqual({
			status: 'Error',
			message:
				'https://a:8080: Could not connect to RavenDB (ECONNREFUSED) | https://b:8080: socket hang up',
		});
	});

	it('asks for a server URL when there is none', async () => {
		const { run, requests } = credentialTest({ serverUrl: '' }, () => ok);

		await expect(run()).resolves.toEqual({
			status: 'Error',
			message: 'Add at least one server URL',
		});
		expect(requests).toHaveLength(0);
	});
});

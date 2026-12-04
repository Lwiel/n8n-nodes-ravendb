import { NodeApiError, NodeOperationError, type JsonObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { buildAgentOptions, parseServerUrls } from '../../nodes/RavenDb/transport/credentials';
import { ravenDbRequest } from '../../nodes/RavenDb/transport/request';
import {
	createExecuteFunctions,
	httpResponse,
	networkError,
	testNode,
	type ExecuteFunctionsOptions,
} from './helpers/executeFunctions';

const missingCertificate = {
	Type: 'InvalidAuth',
	Message:
		'This server requires client certificate for authentication, but none was provided by the client.',
};

function transport(options: Omit<ExecuteFunctionsOptions, 'parameters'>) {
	const { context, requests } = createExecuteFunctions({ parameters: {}, ...options });
	const request = async (path = '/docs') =>
		await ravenDbRequest.call(context, { method: 'GET', database: 'Northwind', path });
	return { request, requests };
}

async function failure(promise: Promise<unknown>) {
	return await promise.then(
		() => {
			throw new Error('Expected the request to fail');
		},
		(error: unknown) => error,
	);
}

describe('parseServerUrls', () => {
	it('splits on new lines, commas and spaces and strips trailing slashes', () => {
		expect(parseServerUrls('https://a:8080/\n https://b:8080//, https://c:8080 \n\n')).toEqual([
			'https://a:8080',
			'https://b:8080',
			'https://c:8080',
		]);
	});

	it('returns no URLs for an empty or missing value', () => {
		expect(parseServerUrls('  \n ')).toEqual([]);
		expect(parseServerUrls(undefined)).toEqual([]);
	});
});

describe('buildAgentOptions', () => {
	it('returns nothing when mTLS is off', () => {
		expect(
			buildAgentOptions({ serverUrl: '', useMtls: false, clientCertificate: 'CERT' }),
		).toBeUndefined();
	});

	it('uses the PEM certificate and key by default', () => {
		expect(
			buildAgentOptions({
				serverUrl: '',
				useMtls: true,
				caCertificate: 'CA',
				clientCertificate: 'CERT',
				clientPrivateKey: 'KEY',
				privateKeyPassphrase: 'secret',
			}),
		).toEqual({ ca: 'CA', cert: 'CERT', key: 'KEY', passphrase: 'secret' });
	});

	it('decodes a Base64 PFX, ignoring line breaks', () => {
		const options = buildAgentOptions({
			serverUrl: '',
			useMtls: true,
			clientIdentityFormat: 'pfx',
			pfxCertificate: 'AAEC\nAwQF',
			clientCertificate: 'ignored',
		});

		expect(options).toEqual({
			ca: undefined,
			passphrase: undefined,
			pfx: Buffer.from([0, 1, 2, 3, 4, 5]),
		});
	});
});

describe('ravenDbRequest', () => {
	it('calls a server-level path when no database is given', async () => {
		const { context, requests } = createExecuteFunctions({
			parameters: {},
			respond: () => ({ Databases: [] }),
		});

		await ravenDbRequest.call(context, { method: 'GET', path: '/databases' });

		expect(requests[0].options).toMatchObject({ url: '/databases', returnFullResponse: true });
	});

	it('rejects a credential without server URLs', async () => {
		const { request } = transport({ credentials: { serverUrl: ' ' } });

		await expect(request()).rejects.toBeInstanceOf(NodeOperationError);
	});

	describe('failover', () => {
		const serverUrl = 'https://a:8080\nhttps://b:8080\nhttps://c:8080';

		it.each(['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED'])(
			'moves to the next URL when the first one fails with %s',
			async (code) => {
				const { request, requests } = transport({
					credentials: { serverUrl },
					respond: ({ baseURL }) => {
						if (baseURL === 'https://a:8080') throw networkError(code);
						return { Results: [] };
					},
				});

				await expect(request()).resolves.toEqual({ Results: [] });
				expect(requests.map((r) => r.options.baseURL)).toEqual([
					'https://a:8080',
					'https://b:8080',
				]);
			},
		);

		it('recognizes the connection error code on an n8n NodeApiError', async () => {
			const { request, requests } = transport({
				credentials: { serverUrl },
				respond: ({ baseURL }) => {
					if (baseURL === 'https://a:8080') {
						throw Object.assign(new Error('The service refused the connection'), {
							httpCode: 'ENOTFOUND',
						});
					}
					return {};
				},
			});

			await request();

			expect(requests).toHaveLength(2);
		});

		it('moves to the next URL when a server answers 503', async () => {
			const { request, requests } = transport({
				credentials: { serverUrl },
				respond: ({ baseURL }) => (baseURL === 'https://a:8080' ? httpResponse(503) : {}),
			});

			await request();

			expect(requests.map((r) => r.options.baseURL)).toEqual(['https://a:8080', 'https://b:8080']);
		});

		it('starts later requests at the URL that last answered', async () => {
			const { request, requests } = transport({
				credentials: { serverUrl },
				respond: ({ baseURL }) => {
					if (baseURL !== 'https://c:8080') throw networkError('ECONNREFUSED');
					return {};
				},
			});

			await request();
			await request();

			expect(requests.map((r) => r.options.baseURL)).toEqual([
				'https://a:8080',
				'https://b:8080',
				'https://c:8080',
				'https://c:8080',
			]);
		});

		it('lists every URL it tried when none can be reached', async () => {
			const { request } = transport({
				credentials: { serverUrl: 'https://a:8080\nhttps://b:8080' },
				respond: ({ baseURL }) => {
					if (baseURL === 'https://a:8080') throw networkError('ECONNREFUSED');
					return httpResponse(503, { Message: 'Database is loading\nmore detail' });
				},
			});

			const error = await failure(request());

			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({
				message: 'Could not reach any RavenDB server',
				description:
					'Tried https://a:8080 (ECONNREFUSED), https://b:8080 (HTTP 503: Database is loading)',
			});
		});

		it('does not fail over on an HTTP error', async () => {
			const { request, requests } = transport({
				credentials: { serverUrl },
				respond: () => httpResponse(404),
			});

			const error = await failure(request());

			expect(error).toMatchObject({ httpCode: '404' });
			expect(requests).toHaveLength(1);
		});

		it('does not fail over on a TLS verification error', async () => {
			const { request, requests } = transport({
				credentials: { serverUrl },
				respond: () => {
					throw networkError('UNABLE_TO_VERIFY_LEAF_SIGNATURE');
				},
			});

			await failure(request());

			expect(requests).toHaveLength(1);
		});
	});

	describe('error explanations', () => {
		it('names an old n8n and a TLS-ending proxy when RavenDB did not receive the client certificate', async () => {
			const { request } = transport({
				credentials: { useMtls: true, clientCertificate: 'CERT', clientPrivateKey: 'KEY' },
				respond: () => httpResponse(403, missingCertificate),
			});

			expect(await failure(request())).toMatchObject({
				httpCode: '403',
				message: 'RavenDB did not receive the client certificate',
				description: expect.stringMatching(/Upgrade n8n to 2\.19 or later.*proxy or load balancer/),
			});
		});

		it('asks for mTLS when the credential has no client certificate', async () => {
			const { request } = transport({ respond: () => httpResponse(403, missingCertificate) });

			expect(await failure(request())).toMatchObject({
				message: 'RavenDB requires a client certificate',
				description: expect.stringContaining('Authenticate With Mutual TLS'),
			});
		});

		it('explains a certificate the server does not know', async () => {
			const { request } = transport({
				credentials: { useMtls: true },
				respond: () =>
					httpResponse(403, {
						Type: 'InvalidAuth',
						Message: "The supplied client certificate 'CN=x' is unknown to the server.",
					}),
			});

			expect(await failure(request())).toMatchObject({
				message: 'RavenDB does not recognize the client certificate',
				description: expect.stringContaining('Manage Server > Certificates'),
			});
		});

		it('names the CA certificate and an old n8n when the server certificate is not trusted', async () => {
			const { request } = transport({
				credentials: { useMtls: true, caCertificate: 'CA' },
				respond: () => {
					throw new NodeApiError(
						testNode,
						networkError('UNABLE_TO_VERIFY_LEAF_SIGNATURE') as unknown as JsonObject,
					);
				},
			});

			expect(await failure(request())).toMatchObject({
				httpCode: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
				message: 'The RavenDB server certificate could not be verified',
				description: expect.stringMatching(
					/does not verify the server certificate.*Upgrade n8n to 2\.19 or later/,
				),
			});
		});

		it('suggests adding a CA certificate when none is set', async () => {
			const { request } = transport({
				respond: () => {
					throw networkError('SELF_SIGNED_CERT_IN_CHAIN');
				},
			});

			expect(await failure(request())).toMatchObject({
				message: 'The RavenDB server certificate could not be verified',
				description: expect.stringContaining('add that CA certificate'),
			});
		});

		it('explains a host name missing from the server certificate', async () => {
			const { request } = transport({
				respond: () => {
					throw networkError('ERR_TLS_CERT_ALTNAME_INVALID');
				},
			});

			expect(await failure(request())).toMatchObject({
				message: 'The RavenDB server certificate does not match the server URL',
			});
		});

		it('uses the first line of the RavenDB message and its exception type', async () => {
			const { request } = transport({
				respond: () =>
					httpResponse(409, {
						Type: 'Raven.Client.Exceptions.ConcurrencyException',
						Message: `Optimistic concurrency violation${'\n'}stack trace`,
					}),
			});

			expect(await failure(request())).toMatchObject({
				httpCode: '409',
				message: 'Optimistic concurrency violation',
				description: 'Raven.Client.Exceptions.ConcurrencyException',
			});
		});
	});
});

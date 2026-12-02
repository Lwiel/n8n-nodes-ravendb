import { beforeAll, describe, expect, it } from 'vitest';

import {
	failoverCredential,
	passphraseCredential,
	pemCredential,
	pfxCredential,
	unreachableServerUrl,
	untrustedCredential,
} from './credentials';
import { signIn } from './restApi';

let session: Awaited<ReturnType<typeof signIn>>;

beforeAll(async () => {
	session = await signIn();
});

describe('RavenDB credential test in n8n', () => {
	it.each([
		['a PEM certificate and key', pemCredential],
		['a passphrase-protected PEM key', passphraseCredential],
		['a Base64 PFX', pfxCredential],
	])('accepts %s the server trusts', async (_label, credential) => {
		await expect(session.testCredential(credential)).resolves.toEqual({
			status: 'OK',
			message: 'Connection successful',
		});
	});

	it('rejects a certificate the server does not know', async () => {
		const result = await session.testCredential(untrustedCredential);

		expect(result.status).toBe('Error');
		expect(result.message).toContain('RavenDB does not recognize the client certificate');
	});

	it('explains the untrusted server certificate when mTLS settings are missing', async () => {
		const result = await session.testCredential({ ...pemCredential, useMtls: false });

		expect(result.status).toBe('Error');
		expect(result.message).toContain('The RavenDB server certificate could not be verified');
		expect(result.message).toContain('add that CA certificate');
	});

	it('reports a server URL it cannot reach', async () => {
		const result = await session.testCredential(failoverCredential);

		expect(result).toEqual({
			status: 'Error',
			message: `${unreachableServerUrl}: Could not connect to RavenDB (ENOTFOUND)`,
		});
	});
});

/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/no-restricted-globals */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface RavenDbTestEnvironment {
	url: string;
	internalUrl: string;
	ca: string;
	clientCertificate: string;
	clientKey: string;
	clientEncryptedKey: string;
	clientKeyPassphrase: string;
	clientPfxBase64: string;
	untrustedCertificate: string;
	untrustedKey: string;
}

export const repositoryRoot = resolve(process.cwd());

export const n8nUrl = process.env.N8N_URL ?? 'http://localhost:5678';

export const dockerDirectory = join(repositoryRoot, 'test', 'docker');

export function loadRavenDbTestEnvironment(): RavenDbTestEnvironment {
	const certificates = resolve(process.env.RAVENDB_CERTS_DIR ?? join(dockerDirectory, 'certs'));
	const read = (name: string) => readFileSync(join(certificates, name), 'utf8');

	return {
		url: process.env.RAVENDB_URL ?? 'https://localhost:8443',
		internalUrl: process.env.RAVENDB_INTERNAL_URL ?? 'https://ravendb:8443',
		ca: read('ca.pem'),
		clientCertificate: read('client.pem'),
		clientKey: read('client.key'),
		clientEncryptedKey: read('client-encrypted.key'),
		clientKeyPassphrase: 'test-passphrase',
		clientPfxBase64: readFileSync(join(certificates, 'client.pfx')).toString('base64'),
		untrustedCertificate: read('untrusted.pem'),
		untrustedKey: read('untrusted.key'),
	};
}

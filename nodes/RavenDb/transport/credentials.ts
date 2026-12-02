export interface RavenDbApiCredentials {
	serverUrls: string;
	useMtls: boolean;
	clientIdentityFormat?: 'pem' | 'pfx';
	caCertificate?: string;
	clientCertificate?: string;
	clientPrivateKey?: string;
	pfxCertificate?: string;
	privateKeyPassphrase?: string;
}

export interface RavenDbAgentOptions {
	ca?: string;
	cert?: string;
	key?: string;
	pfx?: Buffer;
	passphrase?: string;
}

export function parseServerUrls(value: unknown): string[] {
	if (typeof value !== 'string') return [];
	return value
		.split(/[\s,]+/)
		.map((url) => url.replace(/\/+$/, ''))
		.filter((url) => url !== '');
}

export function buildAgentOptions(
	credentials: RavenDbApiCredentials,
): RavenDbAgentOptions | undefined {
	if (!credentials.useMtls) return undefined;

	const shared = {
		ca: credentials.caCertificate || undefined,
		passphrase: credentials.privateKeyPassphrase || undefined,
	};

	if (credentials.clientIdentityFormat === 'pfx') {
		const base64 = (credentials.pfxCertificate ?? '').replace(/\s+/g, '');
		return { ...shared, pfx: base64 ? Buffer.from(base64, 'base64') : undefined };
	}

	return {
		...shared,
		cert: credentials.clientCertificate || undefined,
		key: credentials.clientPrivateKey || undefined,
	};
}

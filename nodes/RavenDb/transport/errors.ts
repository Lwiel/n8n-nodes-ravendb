import type { RavenDbApiCredentials } from './credentials';

export interface ErrorExplanation {
	message: string;
	description?: string;
}

export interface RavenDbErrorBody {
	Type?: string;
	Message?: string;
}

const upgradeN8n = 'Upgrade n8n to 2.19 or later.';

export const connectionErrorCodes = new Set([
	'ECONNREFUSED',
	'ENOTFOUND',
	'EAI_AGAIN',
	'EHOSTUNREACH',
	'ENETUNREACH',
]);

const untrustedServerCertificateCodes = new Set([
	'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
	'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
	'SELF_SIGNED_CERT_IN_CHAIN',
	'DEPTH_ZERO_SELF_SIGNED_CERT',
]);

export function ravenDbErrorBody(body: unknown): RavenDbErrorBody {
	if (body !== null && typeof body === 'object') return body as RavenDbErrorBody;
	if (typeof body === 'string' && body.trim().startsWith('{')) {
		try {
			return JSON.parse(body) as RavenDbErrorBody;
		} catch {
			return {};
		}
	}
	return {};
}

export function explainHttpError(
	statusCode: number,
	body: unknown,
	credentials: RavenDbApiCredentials,
): ErrorExplanation {
	const error = ravenDbErrorBody(body);
	const ravenDbMessage = error.Message ?? '';

	if (statusCode === 403 && ravenDbMessage.includes('requires client certificate')) {
		return credentials.useMtls
			? {
					message: 'RavenDB did not receive the client certificate',
					description: `The credential has a client certificate, but n8n did not send it. n8n versions older than 2.19 drop it. ${upgradeN8n}`,
				}
			: {
					message: 'RavenDB requires a client certificate',
					description:
						'Turn on "Authenticate With Mutual TLS" in the RavenDB credential and add a client certificate issued by your RavenDB cluster.',
				};
	}

	if (statusCode === 403 && ravenDbMessage.includes('is unknown to the server')) {
		return {
			message: 'RavenDB does not recognize the client certificate',
			description:
				'Use a client certificate issued by this RavenDB cluster, or register this one in RavenDB Studio under Manage Server > Certificates.',
		};
	}

	if (ravenDbMessage) {
		return {
			message: ravenDbMessage.split('\n')[0],
			description: error.Type,
		};
	}

	return { message: `RavenDB answered with HTTP ${statusCode}` };
}

export function explainConnectionError(
	code: string | undefined,
	credentials: RavenDbApiCredentials,
): ErrorExplanation | undefined {
	if (code === undefined) return undefined;

	if (untrustedServerCertificateCodes.has(code)) {
		return credentials.useMtls && credentials.caCertificate
			? {
					message: 'The RavenDB server certificate could not be verified',
					description: `The credential has a CA certificate, but n8n did not use it. n8n versions older than 2.19 drop it together with the client certificate. ${upgradeN8n}`,
				}
			: {
					message: 'The RavenDB server certificate could not be verified',
					description:
						'If a private CA signed the server certificate, turn on "Authenticate With Mutual TLS" and add that CA certificate to the credential.',
				};
	}

	if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
		return {
			message: 'The RavenDB server certificate does not match the server URL',
			description: 'Use a server URL whose host name is listed in the RavenDB server certificate.',
		};
	}

	if (connectionErrorCodes.has(code)) {
		return { message: `Could not connect to RavenDB (${code})` };
	}

	return undefined;
}

export function errorCode(error: unknown): string | undefined {
	const candidates: unknown[] = [];
	let current: unknown = error;
	for (let depth = 0; depth < 4 && current !== null && typeof current === 'object'; depth++) {
		const value = current as { code?: unknown; httpCode?: unknown; cause?: unknown };
		candidates.push(value.code, value.httpCode);
		current = value.cause;
	}
	return candidates.find(
		(candidate): candidate is string =>
			typeof candidate === 'string' && /^[A-Z][A-Z0-9_]+$/.test(candidate),
	);
}

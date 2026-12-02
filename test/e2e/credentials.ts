import type { IDataObject } from 'n8n-workflow';
import { inject } from 'vitest';

const environment = inject('ravendb');

export const unreachableServerUrl = 'https://unreachable.invalid:8443';

export const pemCredential: IDataObject = {
	serverUrls: environment.internalUrl,
	useMtls: true,
	clientIdentityFormat: 'pem',
	caCertificate: environment.ca,
	clientCertificate: environment.clientCertificate,
	clientPrivateKey: environment.clientKey,
	privateKeyPassphrase: '',
};

export const passphraseCredential: IDataObject = {
	...pemCredential,
	clientPrivateKey: environment.clientEncryptedKey,
	privateKeyPassphrase: environment.clientKeyPassphrase,
};

export const pfxCredential: IDataObject = {
	serverUrls: environment.internalUrl,
	useMtls: true,
	clientIdentityFormat: 'pfx',
	caCertificate: environment.ca,
	pfxCertificate: environment.clientPfxBase64,
	privateKeyPassphrase: environment.clientKeyPassphrase,
};

export const untrustedCredential: IDataObject = {
	...pemCredential,
	clientCertificate: environment.untrustedCertificate,
	clientPrivateKey: environment.untrustedKey,
};

export const failoverCredential: IDataObject = {
	...pemCredential,
	serverUrls: `${unreachableServerUrl}\n${environment.internalUrl}`,
};

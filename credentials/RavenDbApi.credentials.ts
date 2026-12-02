import type { ICredentialType, INodeProperties } from 'n8n-workflow';

export class RavenDbApi implements ICredentialType {
	name = 'ravenDbApi';

	displayName = 'RavenDB API';

	icon = {
		light: 'file:ravendb.svg',
		dark: 'file:ravendb.dark.svg',
	} satisfies ICredentialType['icon'];

	documentationUrl = 'https://docs.ravendb.net/7.2/start/getting-started';

	properties: INodeProperties[] = [
		{
			displayName: 'Server URLs',
			name: 'serverUrls',
			type: 'string',
			typeOptions: { rows: 3 },
			default: 'http://localhost:8080',
			placeholder: 'https://a.cluster.example.com\nhttps://b.cluster.example.com',
			description:
				'One RavenDB server URL per line, without a database path. The node tries them in order and moves to the next one when a server cannot be reached.',
			required: true,
		},
		{
			displayName: 'Authenticate With Mutual TLS',
			name: 'useMtls',
			type: 'boolean',
			default: false,
			description:
				'Whether to authenticate with an X.509 client certificate, as required by a RavenDB instance secured with mTLS',
		},
		{
			displayName: 'Certificate Format',
			name: 'clientIdentityFormat',
			type: 'options',
			options: [
				{
					name: 'PEM',
					value: 'pem',
					description: 'Paste the certificate and the private key as PEM text',
				},
				{
					name: 'PFX (Base64)',
					value: 'pfx',
					description: 'Paste the .pfx file RavenDB issues, encoded as Base64',
				},
			],
			default: 'pem',
			displayOptions: { show: { useMtls: [true] } },
		},
		{
			displayName: 'CA Certificate',
			name: 'caCertificate',
			type: 'string',
			typeOptions: { password: true, rows: 6 },
			default: '',
			description:
				'PEM-encoded CA certificate to trust, if the RavenDB server uses a certificate not signed by a public CA. Paste the certificate contents directly - do not provide a file path.',
			displayOptions: { show: { useMtls: [true] } },
		},
		{
			displayName: 'Client Certificate',
			name: 'clientCertificate',
			type: 'string',
			typeOptions: { password: true, rows: 6 },
			default: '',
			description:
				'PEM-encoded client certificate issued by the RavenDB cluster. Paste the certificate contents directly - do not provide a file path.',
			displayOptions: { show: { useMtls: [true], clientIdentityFormat: ['pem'] } },
			required: true,
		},
		{
			displayName: 'Client Private Key',
			name: 'clientPrivateKey',
			type: 'string',
			typeOptions: { password: true, rows: 6 },
			default: '',
			description:
				'PEM-encoded private key matching the client certificate. Paste the key contents directly - do not provide a file path.',
			displayOptions: { show: { useMtls: [true], clientIdentityFormat: ['pem'] } },
			required: true,
		},
		{
			displayName: 'Client Certificate (PFX, Base64)',
			name: 'pfxCertificate',
			type: 'string',
			typeOptions: { password: true, rows: 6 },
			default: '',
			description:
				'The client certificate .pfx file issued by the RavenDB cluster, encoded as Base64. Create it with "base64 -w0 client.pfx" on Linux or "[Convert]::ToBase64String([IO.File]::ReadAllBytes(\'client.pfx\'))" in PowerShell.',
			displayOptions: { show: { useMtls: [true], clientIdentityFormat: ['pfx'] } },
			required: true,
		},
		{
			displayName: 'Passphrase',
			name: 'privateKeyPassphrase',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Passphrase protecting the private key or the .pfx file. Leave empty if it is not protected.',
			displayOptions: { show: { useMtls: [true] } },
		},
	];
}

import { describe, expect, it } from 'vitest';

import { RavenDbApi } from '../../credentials/RavenDbApi.credentials';

describe('RavenDB API credential', () => {
	it('keeps the server URLs under serverUrl, where credentials saved with a single URL have it', () => {
		expect(new RavenDbApi().properties[0]).toMatchObject({
			displayName: 'Server URLs',
			name: 'serverUrl',
		});
	});
});

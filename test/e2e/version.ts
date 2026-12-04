import { inject } from 'vitest';

const [major, minor] = inject('n8nVersion').split('.').map(Number);

export const n8nSendsClientCertificate = major > 2 || (major === 2 && minor >= 19);

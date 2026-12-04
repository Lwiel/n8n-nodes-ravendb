#!/usr/bin/env bash
set -euo pipefail
export MSYS_NO_PATHCONV=1

dir="$(cd "$(dirname "$0")" && pwd)/certs"

if [ -f "$dir/client.pfx" ] && [ "${1:-}" != "--force" ]; then
	exit 0
fi

rm -rf "$dir"
mkdir -p "$dir"
cd "$dir"

openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 825 \
	-keyout ca.key -out ca.pem \
	-subj "/CN=n8n-nodes-ravendb test CA" \
	-addext "basicConstraints=critical,CA:TRUE" \
	-addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null

issue() {
	local name="$1" subject="$2" extensions="$3"
	openssl req -newkey rsa:2048 -nodes -sha256 -keyout "$name.key" -out "$name.csr" -subj "$subject" 2>/dev/null
	printf '%b' "$extensions" > "$name.ext"
	openssl x509 -req -sha256 -days 825 -in "$name.csr" -CA ca.pem -CAkey ca.key -CAcreateserial \
		-out "$name.pem" -extfile "$name.ext" 2>/dev/null
	rm "$name.csr" "$name.ext"
}

issue server "/CN=localhost" \
	"basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth,clientAuth\nsubjectAltName=DNS:localhost,DNS:ravendb,IP:127.0.0.1\n"
openssl pkcs12 -export -out server.pfx -inkey server.key -in server.pem -certfile ca.pem -passout pass:

issue client "/CN=n8n-nodes-ravendb test client" \
	"basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=clientAuth\n"
openssl pkey -in client.key -aes256 -passout pass:test-passphrase -out client-encrypted.key
openssl pkcs12 -export -out client.pfx -inkey client.key -in client.pem -passout pass:test-passphrase

issue untrusted "/CN=n8n-nodes-ravendb untrusted client" \
	"basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=clientAuth\n"

openssl x509 -in client.pem -noout -fingerprint -sha1 | cut -d= -f2 | tr -d ':\r\n' > client.thumbprint

chmod 644 ./*

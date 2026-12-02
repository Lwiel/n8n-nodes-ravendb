#!/usr/bin/env bash
set -euo pipefail
export MSYS_NO_PATHCONV=1

cd "$(dirname "$0")"
compose=(docker compose -f docker-compose.yml)

bash generate-certs.sh
echo "CLIENT_THUMBPRINT=$(cat certs/client.thumbprint)" > .env

if [ "${1:-}" = "--e2e" ]; then
	mkdir -p ../e2e/.work
	compose+=(--profile e2e)
fi

"${compose[@]}" up -d

wait_for() {
	local name="$1"
	shift
	for _ in $(seq 1 90); do
		if "$@" > /dev/null 2>&1; then
			echo "$name is up"
			return 0
		fi
		sleep 2
	done
	echo "$name did not start" >&2
	"${compose[@]}" logs >&2
	exit 1
}

wait_for RavenDB "${compose[@]}" exec -T ravendb curl -sf 	--cacert /certs/ca.pem --cert /certs/client.pem --key /certs/client.key 	https://localhost:8443/certificates/whoami

if [ "${1:-}" = "--e2e" ]; then
	wait_for n8n "${compose[@]}" exec -T n8n wget -q -O /dev/null http://localhost:5678/healthz/readiness
fi

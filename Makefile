PYTHON ?= python3
RUFF ?= ruff

.PHONY: demo setup-live private-dev meter-test bootstrap fmt fmt-check lint typecheck test build check db-migrate db-status db-test rules-test api-test e2e-test cds-unit cds-lint cds-test

demo:
	bash tools/demo.sh

setup-live:
	bash tools/prepare-live-osm.sh
	@$(PYTHON) tools/prepare-private-ppd.py "$${CURBOS_PRIVATE_CONFIG:-$${XDG_CONFIG_HOME:-$$HOME/.config}/curbos/private-dev.env}" || \
		printf '%s\n' 'Optional LADOT permit district update unavailable. OSM setup is ready and any existing district snapshot is preserved.'

private-dev:
	bash tools/private-dev.sh

bootstrap:
	npm --prefix apps/web ci

fmt:
	cd backend && gofmt -w .

fmt-check:
	@files="$$(gofmt -l backend)" || exit $$?; \
	if [ -n "$$files" ]; then \
		echo "Go files require formatting:"; \
		echo "$$files"; \
		exit 1; \
	fi

lint:
	cd backend && go vet ./...
	npm --prefix apps/web run lint

typecheck:
	npm --prefix apps/web run typecheck

test:
	cd backend && go test -race ./...
	npm --prefix apps/web run test -- --run
	PYTHONDONTWRITEBYTECODE=1 $(PYTHON) -m unittest discover -s tests/fixtures -p test_private_osm.py

build:
	mkdir -p backend/bin
	cd backend && go build -trimpath -o bin/curbos-api ./cmd/api
	npm --prefix apps/web run build

check: fmt-check lint typecheck test build

db-migrate:
	bash db/goose.sh up

db-status:
	bash db/goose.sh status

db-test:
	bash tests/db/smoke.sh

rules-test:
	bash tests/db/smoke.sh rules

meter-test:
	bash tests/db/meter-smoke.sh

api-test:
	bash tests/db/smoke.sh api

e2e-test:
	bash tests/db/smoke.sh e2e

cds-unit:
	PYTHONDONTWRITEBYTECODE=1 $(PYTHON) -m unittest discover -s tests/cds -p 'test_*unit.py' -v

cds-lint:
	$(RUFF) check data/cds_capture data/cds_validate data/cds_publish data/cds_readiness tests/cds
	$(RUFF) format --check data/cds_capture data/cds_validate data/cds_publish data/cds_readiness tests/cds

cds-test:
	CURBOS_TEST_PYTHON="$(PYTHON)" bash tests/db/smoke.sh cds

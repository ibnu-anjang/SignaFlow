.PHONY: start build-start stop update backup dev-start dev-stop desktop menu logs status stats health check

start:
	./start.sh

build-start:
	./start.sh --build

stop:
	./stop.sh

update:
	./scripts/update.sh

backup:
	./scripts/backup.sh

desktop:
	./scripts/install-desktop.sh

menu:
	./scripts/menu.sh

dev-start:
	npm run start:dev

dev-stop:
	npm run stop:dev

logs:
	docker compose logs -f --tail=100

status:
	docker compose ps -a

stats:
	docker stats --no-stream signaflow-db signaflow-app signaflow-proxy

health:
	@curl -kfsS https://127.0.0.1/api/v1/health && echo ""

check:
	npm run check

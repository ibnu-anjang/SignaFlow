.PHONY: start build-start stop update backup dev-start dev-stop desktop menu logs status stats health check

start:
	./scripts/linux/start.sh

build-start:
	./scripts/linux/start.sh --build

stop:
	./scripts/linux/stop.sh

update:
	./scripts/linux/update.sh

backup:
	./scripts/db/backup.sh

desktop:
	./scripts/linux/install-desktop.sh

menu:
	./scripts/linux/menu.sh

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

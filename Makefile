# Shortcuts for the npm scripts in package.json, which stay the source of truth.
# Run `make` on its own to list them.
#
# Every target first switches to the Node version in .nvmrc when nvm is installed, because the
# machine's default Node may be older than SvelteKit 3 needs.

SHELL := /bin/bash
.DEFAULT_GOAL := help

NVM_SH := $(or $(NVM_DIR),$(HOME)/.nvm)/nvm.sh
NODE := if [ -s "$(NVM_SH)" ]; then . "$(NVM_SH)" && nvm use --silent >/dev/null; fi;

.PHONY: help setup dev build preview check lint format test test-unit test-e2e verify \
	db-start db-stop db-setup db-generate db-migrate db-seed db-studio reset-link screenshots \
	docker-build docker-run

help: ## List the commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-z0-9-]+:.*## / {printf "  \033[1m%-14s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

## Getting started

setup: ## Install packages and the test browser, then start and migrate the database
	@test -f .env || { cp .env.example .env; echo "Created .env. Set BETTER_AUTH_SECRET in it: openssl rand -base64 32"; }
	@$(NODE) npm install
	@$(NODE) npx playwright install chromium
	@$(NODE) npm run db:setup

dev: ## Start the dev server at http://localhost:5173
	@$(NODE) npm run dev

## Checks

check: ## Type-check the project
	@$(NODE) npm run check

lint: ## Check formatting and lint rules
	@$(NODE) npm run lint

format: ## Fix formatting
	@$(NODE) npm run format

test: ## Run unit, database and browser tests once
	@$(NODE) npm test

test-unit: ## Run unit, database and component tests once
	@$(NODE) npm run test:unit -- --run

test-e2e: ## Run the Playwright browser tests
	@$(NODE) npm run test:e2e

verify: ## Run every check, then a production build (before each commit)
	@$(NODE) npm run verify

## Builds

build: ## Build for production
	@$(NODE) npm run build

preview: ## Serve the production build locally
	@$(NODE) npm run preview

## Database

db-start: ## Start local Postgres
	@$(NODE) npm run db:start

db-stop: ## Stop local Postgres
	@$(NODE) npm run db:stop

db-setup: ## Start Postgres, create the test database and apply migrations
	@$(NODE) npm run db:setup

db-generate: ## Create a migration from schema changes: make db-generate NAME=add_thing
	@$(NODE) npm run db:generate -- $(if $(NAME),--name $(NAME))

db-migrate: ## Apply migrations
	@$(NODE) npm run db:migrate

db-seed: ## Create or replace the demo company (local only)
	@$(NODE) npm run db:seed

db-studio: ## Browse the database in Drizzle Studio
	@$(NODE) npm run db:studio

screenshots: ## Retake the README screenshots and demo GIF (needs make db-seed, make dev and ffmpeg)
	@$(NODE) npm run screenshots

## Support

reset-link: ## Print a password reset link: make reset-link EMAIL=person@example.com
	@test -n "$(EMAIL)" || { echo "Give an email: make reset-link EMAIL=person@example.com"; exit 1; }
	@$(NODE) npm run reset-link -- $(EMAIL)

## Docker

docker-build: ## Build the production image as chairside
	docker build -t chairside .

docker-run: ## Run the image on port 3000 with production.env
	docker run -p 3000:3000 --env-file production.env chairside

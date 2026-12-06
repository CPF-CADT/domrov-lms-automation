# Per-service CI and CD templates - test

The [workflow templates](workflows) are mock examples for sharing. The active workflows in `.github/workflows/` deploy all five backends and both frontends to VPS 1. See the [production deployment guide](../../infra/deploy/README.md) for GitHub settings and live hosting.

| Service | CI | Mock CD | Compose target |
| --- | --- | --- | --- |
| User | `user-ci.yml` | `user-cd.yml` | `user` |
| Academic | `academic-ci.yml` | `academic-cd.yml` | `academic-service` |
| Payment | `payment-ci.yml` | `payment-cd.yml` | `payment-service` |
| Evaluation | `evaluation-ci.yml` | `evaluation-cd.yml` | `evaluation-service` |
| Code Execution | `code-execution-ci.yml` | `code-execution-cd.yml` | `code-execution` on a separate worker host |

## GitHub setup

- In **Settings → Secrets and variables → Actions**, add the repository variable `DOCKER_USERNAME` with the Docker Hub username and the repository secret `DOCKERHUB_TOKEN` with write access to the image repositories. Use the same Docker Hub namespace in the server's `DOCKER_REGISTRY`.
- Pull requests build Docker images. Pushes to `main` publish the image for each changed service under the full commit SHA. Changes to the shared CI workflow rebuild all five services.
- Each CD workflow must exist on the default branch. After a successful publishing workflow from a push to `main`, it uses that workflow's `head_sha` for the service tag.

## What the mock shows

If only Payment changes, only Payment CI builds and publishes. Payment CD prints the new `PAYMENT_IMAGE_TAG` and the commands to pull and start `payment-service`. The other four tags do not change. The mock prints commands without connecting to a server or changing an env file. It needs no SSH secrets.

## When you connect a VPS

Bootstrap the stack using the [production Compose guide](../../infra/deploy/README.md). Keep `.env.production` on the VPS. Replace the mock with your SSH deployment step and run the printed commands in the deployment directory. Serialize deployments on the host with a shared lock around the release file update, pull, and rollout so concurrent services cannot overwrite each other's tags. Keep the previous tag and record the new tag after the service passes its health check. Prepare any required database migrations before rolling out an image that needs them.

Production Compose runs all five backends on VPS 1. The Code Execution mock refers to `compose.worker.yml` as an example for a separate worker host. The React frontends follow the static build and upload process in the production guide.

## Frontend CI and mock CD

| App | CI | Mock CD | VPS path relative to the Compose file |
| --- | --- | --- | --- |
| React Client | `react-client-ci.yml` | `react-client-cd.yml` | `frontend/client/` |
| React Admin | `admin-ci.yml` | `admin-cd.yml` | `frontend/admin/` |

Each CI workflow runs `npm ci` and `npm run build` when its app or CI file changes. On `main`, it uploads the static build as a GitHub Actions artifact named with the commit SHA. Mock CD downloads that artifact from the exact successful CI run, checks for `index.html`, and prints the target directory. These frontend workflows need no Docker Hub or SSH credentials.

Use the repository variable `PRODUCTION_API_BASE_URL` to override the build-time API origin, which defaults to `https://api.domrov.me`. Admin uses it at build time. Production Nginx serves the Client runtime config from Compose's `API_BASE_URL`. Keep both values aligned.

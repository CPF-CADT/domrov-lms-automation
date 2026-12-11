# Deploy DOMROV on AWS

```bash
python3 infra/deploy/up.py
python3 infra/deploy/down.py
```

`up.py` installs the required Ansible collections and builds both frontends from the checked-out source using `npm ci`. It uses the Git-ignored `infra/ansible/vault.yml` and publishes from both apps’ local `dist/` folders. `down.py` stops the production Compose containers, including monitoring. It preserves containers, volumes, AWS, and Cloudflare DNS. Host Nginx may continue serving static pages.

`up.py` applies Terraform, passes the Terraform IPs to [inventory.yml](../ansible/inventory.yml), runs the PostgreSQL playbook, and deploys the app. The standard Compose stack includes all five backends, RabbitMQ, both frontends, and Grafana with its monitoring services. Grafana requires credentials once. No monitoring flag is needed.

## Prepare once

1. Install Python 3.12 or later, Terraform, OpenSSH, Ansible Core 2.19 or later, and Node.js with npm.
2. Load AWS credentials, populate `infra/terraform/terraform.tfvars`, and keep the existing `rag` private key at `~/.ssh/rag.pem`. Edit `SSH_KEY` in `up.py` if it is stored elsewhere. Terraform looks up the existing `rag` key pair in the deployment account and region. For an existing stack, use its original Terraform state and trusted SSH host keys. VPS 2 connects through VPS 1. `up.py` defaults to `FRESH = True`, which permits an empty state and accepts new SSH host keys on first connection. Set `FRESH = False` to require an existing stack and trusted SSH host keys. An existing server can be configured without applying Terraform by setting `CONFIGURE_ONLY = True` in `up.py`.
3. Copy [vault.example.yml](../ansible/vault.example.yml) to `infra/ansible/vault.yml` with mode `0600`. Fill in the five CI image tags, the app secrets, and Grafana credentials. For existing PostgreSQL, use its current `dev` password. For an empty cluster, generate a 64-character hex password with `openssl rand -hex 32`. Grafana uses its own login. Encrypt the file with `ansible-vault encrypt infra/ansible/vault.yml`, then keep the vault password outside Git. The command prompts by default, or reads `VAULT_ID` from `up.py` for a configured password source.
4. The default build targets `https://api.domrov.me`. If the API host in Vault differs, update `FRONTEND_API_URL` in `up.py`. For prebuilt CI artifacts, set `BUILD_FRONTENDS = False` and point `CLIENT_BUILD` and `ADMIN_BUILD` to directories containing `index.html`. The playbook preserves frontend builds and image tags already deployed on the server.
5. Set `cloudflare_zone_id` and `cloudflare_api_token` in your Git-ignored `infra/terraform/terraform.tfvars`. Use a DNS Edit token scoped to `domrov.me`. If the token variable is omitted, the provider reads `CLOUDFLARE_API_TOKEN`. Terraform manages the four proxied web records and a DNS-only `db.domrov.me` record. Import any existing matching records before applying, using the original DOMROV Terraform state.

### Adopt existing Cloudflare records

Use the Cloudflare DNS record ID for each existing hostname. For example, to adopt the existing database A record:

```bash
terraform -chdir=infra/terraform import cloudflare_dns_record.database "$TF_VAR_cloudflare_zone_id/$DB_RECORD_ID"
```

For each existing web A record, use the address `cloudflare_dns_record.web["hostname"]` with the full hostname. Review the plan for conflicts with existing records, for the intended origin IPs, and for any unexpected AWS changes.

The public DNS answer for `db.domrov.me` is VPS 2’s private IP. Keep inbound PostgreSQL on port 5432 restricted to VPS 1. The generated database URLs currently use the private IP with `sslmode=verify-full`. A backend configured to use `db.domrov.me` with the same TLS verification needs that name in the PostgreSQL certificate as a DNS SAN. The Cloudflare website certificate is separate.

The proxied web records assume Cloudflare Origin CA with Full (strict) or an existing browser-trusted origin certificate. If bootstrapping Let’s Encrypt with DNS-only records, coordinate the first certificate issuance before switching those records to proxied.

### Cloudflare Origin CA files

Place the Cloudflare Origin CA certificate in `infra/certificates/domrov.pem` and its matching private key in `infra/certificates/domrov.key`. Both local files are ignored by Git. When Vault selects `domrov_tls_mode: origin-ca`, Ansible uploads the pair if neither server file exists and reuses a pair already installed.

On VPS 1, Nginx reads the public certificate from `/etc/nginx/ssl/domrov.pem` and its matching private key from `/etc/nginx/ssl/domrov.key`. Confirm the public certificate with `openssl x509 -in infra/certificates/domrov.pem -noout -issuer -enddate -ext subjectAltName`. The required names are `domrov.me` and its `admin`, `api`, and `grafana` subdomains. A certificate with both `domrov.me` and `*.domrov.me` covers this set. Keep the four DNS records proxied and set Cloudflare SSL/TLS to **Full (strict)** before using `domrov_tls_mode: origin-ca`.

AWS assigns the VPS 1 Elastic IP and Terraform exposes it as `app_public_ip`. For an existing stack, the original state tracks that address. Existing EC2 instances keep their launch key setting. New instances use `ssh_key_name`. Terraform releases management of the former key pair while preserving it in AWS. Review the plan before applying.

## Server responsibilities

| Playbook | Responsibility |
| --- | --- |
| [VPS 2](../ansible/vps2.yml) | Installs PostgreSQL 16, manages the five databases and required grants and extensions, and allows TLS traffic only from the app private IP. It preserves the existing login password and certificate. |
| [VPS 1](../ansible/vps1.yml) | Installs Docker, Compose, Nginx, and Certbot. Verifies a TLS query against every database before app startup, installs the production env and runtime files, imports RabbitMQ topology, runs migrations, starts Compose, and verifies HTTPS including Grafana’s login gate. The setup steps are grouped in [tasks/](../ansible/tasks/). |

The gateway binds to loopback on `8088`. Grafana binds to loopback on `8005`. Code Execution has no published host port. Ansible provisions a dedicated PostgreSQL monitoring login and starts the exporter over private TLS. Set `POSTGRES_EXPORTER_DSN` in Vault to use an existing monitoring login instead. Set `OLLAMA_BASE_URL` when AI feedback uses a separate Ollama endpoint.

### Update monitoring on existing servers

Ansible syncs Grafana provisioning and monitoring configs, recreates the affected monitoring containers, and verifies that Prometheus receives the expected metrics. Run from the repository root using the Terraform state and SSH host keys for the current servers.

```bash
ansible-playbook -i infra/ansible/inventory.yml infra/ansible/site.yml \
  --tags monitoring --vault-id prompt -e @infra/ansible/vault.yml \
  -e "app_public_ip=$(terraform -chdir=infra/terraform output -raw app_public_ip)" \
  -e "app_private_ip=$(terraform -chdir=infra/terraform output -raw app_private_ip)" \
  -e "database_private_ip=$(terraform -chdir=infra/terraform output -raw database_private_ip)"
```

Grafana loads the dashboards automatically. The application logs dashboard includes an HTTP status/log-level table: 2xx and 3xx are `info`, 4xx are `warn`, and 5xx are `error`. RabbitMQ latency and application traces appear after the corresponding application activity.
If a cAdvisor check fails, Ansible reports raw CPU samples and Compose labels, the CPU series retained by Prometheus, and recent cAdvisor logs.

### Update Grafana email alerts

Grafana reuses the User service's SMTP settings from the deployed environment. It evaluates Loki for backend HTTP 500 responses and Prometheus for failed service readiness probes, then emails the provisioned DOMROV contact point. A service must remain unavailable for one minute before its alert fires.

```bash
ansible-playbook -i infra/ansible/inventory.yml infra/ansible/vps1.yml \
  --limit vps1 --tags grafana-alerts \
  -e "app_public_ip=$(terraform -chdir=infra/terraform output -raw app_public_ip)"
```

Run this from the repository root after an initial deployment. The task uses the existing production environment, so it does not prompt for the Vault password. In Grafana, use **Alerting → Contact points → DOMROV HTTP 500 email → Test** to verify delivery.

## Existing servers and routine releases

If a failed deployment saved an incorrect image tag in the remote environment, update the image tags in Vault and run:

```bash
DOMROV_REFRESH_IMAGE_TAGS=1 python3 infra/deploy/up.py
```

This refreshes the five backend image tags from Vault. A normal run preserves the image tags already selected by CI/CD.


Pause production CD while applying server configuration so it cannot share writes to the production env or containers. Set `CONFIGURE_ONLY = True` in `up.py` for the first Ansible adoption of the existing servers. The playbook stops if a different stack owns port `8088`. Schedule the transition from the source-built stack and back up PostgreSQL, Academic uploads, payment receipts, RabbitMQ, and frontend releases before switching.

Run Ansible before enabling [VPS CD](../../.github/workflows/_vps-cd.yml) so the [CI release helper](../../scripts/deploy-release.py) is installed on VPS 1. In GitHub's `production` environment, set `VPS_HOST`, `VPS_USER`, and `VPS_DEPLOY_DIR` as variables and `VPS_SSH_PRIVATE_KEY` and `VPS_SSH_KNOWN_HOSTS` as secrets. Set `DOCKER_USERNAME` and `DOCKERHUB_TOKEN` in the repository's Actions settings for backend CI.

For backend changes, the five service CI workflows first publish their images, while Backend Integration CI runs the migration and full-stack smoke gate. Backend CD starts only after that integration workflow succeeds, then waits for the matching successful service CI run for the same commit before deploying its image. Frontend CD continues after its own successful static CI workflow. GitHub Actions passes the full commit SHA and CI run number automatically. After the first deployment, confirm login and a complete authenticated code-submission workflow.

Terraform owns AWS networking and instance resources. Ansible owns host packages, Docker Compose, runtime configuration, persistent storage, and the `deploy-release.py` helper. CD owns only the selected image tag or frontend release and uses that helper under the deployment lock. Frontend releases are retained on the VPS with a bounded rollback window, so repeated CD runs do not fill the disk.

Set secret rotation separately, since replacing a live database or RabbitMQ credential requires coordinating both sides.

Ansible installs the server packages and configures both hosts after Ubuntu finishes cloud-init. Terraform preserves the recorded user data on existing EC2 instances. For a server still running the source-built stack, keep a copy of its working deployment files and environment for rollback before switching.

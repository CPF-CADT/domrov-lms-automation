# Deploy Domrov to AWS

This guide covers the source-built installation in `/opt/domrov`. The repository's per-service CI/CD pipeline uses the separate [prebuilt-image deployment guide](../docs/production-compose.md) and `compose.prod.yml`.

The Domrov Terraform root is [terraform/domrov](../terraform/domrov). It provisions two Ubuntu 24.04 EC2 instances in Singapore. The app uses a c6i.xlarge (4 vCPU, 8 GiB) and the database uses a c6i.large (2 vCPU, 4 GiB). The app has a stable public IPv4 address. The database instance uses a public IPv4 address for outbound Ubuntu updates. Its security group accepts TCP 22 and 5432 from the app security group over private addresses. Connect to the database host with SSH ProxyJump through the app server. The public app security group allows HTTP and HTTPS and restricts SSH to the supplied CIDR.

## Deployment record — November 27, 2026

This was a fresh deployment. Terraform created 19 AWS resources in Singapore (`ap-southeast-1`), including a dedicated VPC and subnet, two EC2 instances, security groups, and an Elastic IP. A follow-up Terraform plan found no drift. The Domrov configuration and state use their own Terraform working directory.

| Instance | Address | Deployed components |
| --- | --- | --- |
| App | `54.169.118.248` (Elastic IP) | Docker Engine, Docker Compose, Nginx, Certbot, both frontends, API gateway, five backends, and RabbitMQ. The website, admin dashboard, and gateway bind to host loopback on `5173`, `5174`, and `8088`. The AWS security group permits public TCP `80` and `443` and permits SSH from the approved IPv4 `/32` only. |
| Database | `10.48.1.20` (private IP) | Native PostgreSQL 16 on encrypted EBS. The security group allows TCP `5432` and `22` from the app security group. Administrators reach it through the app server with SSH ProxyJump. |

The production Compose override uses native PostgreSQL for `auth_db`, `academic_db`, `payment_db`, `evaluation_db`, and `execution_db`. On the current deployment, all five backends authenticate as `dev` and verify the PostgreSQL server certificate. The original service roles still own their databases. The deployment initialized the five databases, enabled the extensions needed by the migrations, applied the startup migrations, and imported the RabbitMQ topology. The app's runtime credentials are stored in `/opt/domrov/deployment/app.env` with restricted permissions.

Two application fixes were included. React client imports now match filename capitalization so the build succeeds on Linux. Password login now waits for the database lookup before checking the account. The auth-service suite passed all seven tests, including the new successful-login regression test.

| Live check during deployment | Result |
| --- | --- |
| Production Compose startup | All nine services started successfully. Every service with a health check passed it. |
| Student and teacher frontend, and admin dashboard | Both returned HTTP `200` over loopback. |
| API gateway and password login | `/health` returned `ok`. An unknown-account login returned HTTP `401`. |
| PostgreSQL connectivity | The app server verified the database certificate. PostgreSQL reported TLS on the active connections for all five application databases. |
| Public HTTPS tooling | `nginx -t` passed and Certbot was installed. |

The app's temporary HTTP preview uses the Elastic IP. Public DNS, the domain-based Nginx routes, and the Let's Encrypt certificate are pending a registered domain. Email verification and password resets need SMTP. The first SuperAdmin still needs to be provisioned. The checks above were run during deployment and reflect that point in time.

## SSH with the `rag` key

The EC2 key pair in Singapore is `rag` (`key-001aa9aa64f0e3c47`). On November 27, 2026, the public key derived from `~/.ssh/rag.pem` was matched against AWS and added to the `ubuntu` account on both existing servers. SSH login was verified on the app server and on the database server through the app server. The original key is still authorized for recovery. Terraform uses its `ssh_public_key` input for instance provisioning.

Set the server addresses from Terraform in a shell in the repository root, then connect from the IPv4 address allowed by the app security group.

```sh
APP_IP=$(terraform -chdir=terraform/domrov output -raw app_public_ip)
DB_IP=$(terraform -chdir=terraform/domrov output -raw database_private_ip)
ssh -o IdentitiesOnly=yes -i "$HOME/.ssh/rag.pem" "ubuntu@$APP_IP"
```

Use the app server as the SSH jump host for PostgreSQL. Specify the key for both SSH connections:

```sh
ssh -o IdentitiesOnly=yes -i "$HOME/.ssh/rag.pem" \
  -o "ProxyCommand=ssh -o IdentitiesOnly=yes -i ~/.ssh/rag.pem -W %h:%p ubuntu@$APP_IP" \
  "ubuntu@$DB_IP"
```

## Provision

With credentials for the approved account, copy `terraform/domrov/terraform.tfvars.example` to `terraform/domrov/terraform.tfvars` and fill in the account ID, SSH CIDR, and public SSH key. Set the region, network ranges, private IPs and instance types there for a separate environment. The two private IPs must be distinct and usable within the app subnet. Review the plan before applying it. A change to EC2 user data can affect the existing database instance, so review such a plan separately from an application release. Keep Terraform state and plans private.

```sh
terraform -chdir=terraform/domrov init
terraform -chdir=terraform/domrov fmt -check -recursive
terraform -chdir=terraform/domrov validate
terraform -chdir=terraform/domrov plan -out=domrov.tfplan
terraform -chdir=terraform/domrov apply domrov.tfplan
```

Use the outputs to set `APP_IP` and `DB_IP` in a shell in the repository root. Use `APP_HOST`, `ADMIN_HOST`, and `API_HOST` for three hostnames under the same domain.

For a deployment waiting on DNS, use reserved placeholders such as `domrov.example`, `admin.domrov.example`, and `api.domrov.example`. The website can be made reachable by public IP while HTTPS is pending.

## Initialize PostgreSQL and start Domrov

Wait for both instances to finish cloud-init. Use SSH options for your private key if your SSH agent does not already have it.

```sh
ssh "ubuntu@$APP_IP" 'sudo cloud-init status --wait'
ssh -J "ubuntu@$APP_IP" "ubuntu@$DB_IP" 'sudo cloud-init status --wait'
```

For a fresh environment, set `SECRET_DIR` to a new directory outside the repository. Generate the application settings and a shared `dev` password once, then reuse those files on retries.

```sh
bash deployment/create-env.sh "$SECRET_DIR" "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$DB_IP"
rsync -az --exclude=.git --exclude=node_modules --exclude=dist --exclude='.env*' --exclude='*.env' \
  --exclude='.DS_Store' --exclude='*.tsbuildinfo' --exclude='*.pem' --exclude='*.key' \
  apps infra observability deployment docker-compose.yml docker-compose.production.yml \
  "ubuntu@$APP_IP:/opt/domrov/"
scp -J "ubuntu@$APP_IP" deployment/init-databases.sh "ubuntu@$DB_IP:init-databases.sh"
ssh -J "ubuntu@$APP_IP" "ubuntu@$DB_IP" 'sudo bash ~/init-databases.sh' < "$SECRET_DIR/database-dev.env"
ssh -J "ubuntu@$APP_IP" "ubuntu@$DB_IP" 'cat /etc/postgresql/16/main/domrov.crt' > "$SECRET_DIR/database-ca.crt"
ssh "ubuntu@$APP_IP" 'umask 077; set -C; cat > /opt/domrov/deployment/app.env' < "$SECRET_DIR/app.env"
scp "$SECRET_DIR/database-ca.crt" "ubuntu@$APP_IP:/opt/domrov/deployment/database-ca.crt"
ssh "ubuntu@$APP_IP" 'chmod 600 /opt/domrov/deployment/app.env && chmod 644 /opt/domrov/deployment/database-ca.crt && sudo bash /opt/domrov/deployment/start-app.sh'
```

The upload refuses to overwrite an existing `app.env`. On a fresh deployment retry with the same configuration, verify the existing file and resume with the certificate copy and app startup.

On fresh clusters the five database owner roles are created without login credentials. The shared `dev` login inherits their database permissions, including owner-level DDL, and cannot assume those identities. Bootstrap restricts TLS authentication for `dev` to the five application databases and the app instance's private IP. The backends verify the server using the copied public certificate.

For the existing deployment, keep its current `app.env`, TLS files, and live credentials. Ordinary releases reuse them. If the database grants need repair, `sudo bash init-databases.sh --existing` on the database host requires the five expected databases and the existing `dev` login. It leaves existing passwords, database ownership, and data in place. The old five-password input format is retired. Keep any original credential file private if it is still needed for recovery.

The app startup runs the schema migrations and imports the RabbitMQ topology. Configure SMTP in `/opt/domrov/deployment/user.env` before testing account signup or reset, and provision the first SuperAdmin through an authorized operator step. Bakong defaults to mock mode, while AI evaluations require an Ollama endpoint. The original CI deployment workflow targets a separate layout.

## Temporary public HTTP preview

The public-IP Nginx site accepts requests for the app Elastic IP on port `80` and sends them to the `domrov.example` frontend route on `127.0.0.1:8180`. The preview listener binds only to loopback. The temporary route serves the frontend. Account and admin workflows use the domain-based HTTPS deployment.

After uploading the deployment scripts, run this on the app server to configure the Nginx route without restarting Compose. On a fresh installation, pass the same IP to `sudo bash /opt/domrov/deployment/start-app.sh "$APP_IP"` to configure the route after Compose is ready. The generated Nginx site persists across app redeployments and host restarts.

```sh
sudo bash /opt/domrov/deployment/configure-public-http.sh "$APP_IP"
```

From outside the server, open the app public IP over HTTP and verify that the Domrov page loads.

## Serve production domains with host Nginx

Set `APP_HOST=domrov.me`, `ADMIN_HOST=admin.domrov.me`, `API_HOST=api.domrov.me`, and `GRAFANA_HOST=grafana.domrov.me` for the production environment. Bootstrap with four DNS-only A records pointing to the `app_public_ip` output. If the records need changing, set `CLOUDFLARE_ZONE_ID` and supply a zone-scoped DNS Write token via `CLOUDFLARE_API_TOKEN` on a trusted machine. The script previews the changes and stops for conflicting address records.

```sh
python3 deployment/configure-cloudflare-dns.py "$APP_IP" "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$GRAFANA_HOST"
python3 deployment/configure-cloudflare-dns.py "$APP_IP" "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$GRAFANA_HOST" --apply
```

After DNS propagates, upload the release and start the production Compose stack. Run this on the app server to serve the three application domains and keep Grafana offline:

```sh
sudo bash /opt/domrov/deployment/deploy-https.sh --grafana-disabled --dry-run-renewal \
  "$APP_IP" "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$GRAFANA_HOST"
```

The rollout publishes static client and admin builds under `/srv/domrov/frontend`, sets the public origins in `app.env`, and installs `/etc/nginx/sites-available/domrov`. Named HTTP requests receive an HTTPS 301 redirect, with an exception for ACME challenges. The API stays on `127.0.0.1:8088`. Grafana's certificate is included, and disabled mode serves HTTPS 503 on that hostname. The IP preview stays active. Later app releases refresh the active static build.

For Grafana activation, run `sudo bash deployment/configure-grafana-credentials.sh` in a trusted VPS 1 terminal. It prompts for separate Nginx and initial Grafana credentials and preserves any existing credential files. Run the HTTPS deployment again without `--grafana-disabled`. The monitoring profile uses the existing Grafana volume and binds port `8005` only to loopback. Verify both the Nginx Basic Auth prompt and Grafana's own sign-in with authorized credentials.

After origin HTTPS and renewal pass, use Cloudflare **SSL/TLS → Overview → Full (strict)** if the zone setting is suitable for its other proxied hosts. To scope the change, create a Configuration Rule for these four hostnames and set **SSL → Full (strict)**. In **DNS → Records**, switch those four A records to **Proxied** if you want Cloudflare to enforce the mode. Leave database DNS outside this change. On later rollouts with proxying enabled, add `--cloudflare-proxied` and test renewal again.

The scripts restore the previous app and Nginx configuration if activation fails and retain the issued certificate for retry. Nginx configuration snapshots are kept in `/var/backups/domrov-nginx`. Static releases are retained under `/srv/domrov/frontend/.releases` and can be restored with `deployment/publish-frontends.sh --restore RELEASE_TARGET`.

### Cloudflare Origin CA

Keep the browser-trusted certificate active while moving DNS traffic to Cloudflare. Verify the Cloudflare edge certificate is active, set SSL/TLS to **Full (strict)** for these hostnames, and set all four records to **Proxied**. Enable **Always Use HTTPS** in **SSL/TLS → Edge Certificates** if the zone-wide setting fits the other hosts. Allow the old DNS TTL to expire and verify public HTTPS through Cloudflare before switching the origin. The DNS bootstrap helper above sets records to DNS-only and is for use before this cutover.

On a fresh VPS, securely copy the existing PEM certificate, private key, and the applicable public Cloudflare Origin CA root into a private temporary directory using SCP or SFTP. Use the installer and delete the temporary copies when it finishes.

```sh
sudo bash deployment/install-origin-certificate.sh "$CERT_FILE" "$KEY_FILE" "$CA_FILE" \
  "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$GRAFANA_HOST"
```

The installer validates the pair and hosts and installs `/etc/nginx/ssl/domrov.pem`, `/etc/nginx/ssl/domrov.key`, and the public CA root. It reuses identical files and stops if a different pair is already installed. Keep the input files outside the repository.

With authorization to switch the origin after proxy verification, run the existing rollout in Origin CA mode. Keep `--grafana-disabled` while Grafana is offline.

```sh
sudo bash /opt/domrov/deployment/deploy-https.sh --cloudflare-origin-ca --grafana-disabled \
  "$APP_IP" "$APP_HOST" "$ADMIN_HOST" "$API_HOST" "$GRAFANA_HOST"
```

Origin CA mode uses the Cloudflare CA root for direct origin checks and the system trust store for Cloudflare edge checks. It skips Certbot and rolls back Nginx if verification fails. Keep the previous browser-trusted certificate and the managed Nginx backup for rollback. Restore them before switching any of these records back to DNS-only.

## GitHub Actions deployment

The separate [Domrov server workflow](../.github/workflows/domrov-server.yml) is manual and targets `main`. It uses the `domrov-production` GitHub environment and is independent of the per-service CI/CD workflows. GitHub needs the workflow on its default branch before manual runs appear. Coordinate that merge with the existing workflows triggered by pushes to `main`.

| Scope | Setting | Purpose |
| --- | --- | --- |
| Environment secret | `DOMROV_DEPLOY_SSH_KEY` | Private key generated for this workflow. |
| Environment variables | `DOMROV_DEPLOY_HOST`, `DOMROV_DEPLOY_USER`, `DOMROV_DEPLOY_PORT` | App server address, `ubuntu`, and SSH port `22`. |
| Environment variable | `DOMROV_DEPLOY_KNOWN_HOSTS` | App server's pinned SSH host key. |
| Environment variable | `DOMROV_DEPLOY_ENABLED` | Set to `true` only when release deployment has been approved and tested. |
| Repository variable | `DOMROV_DEPLOY_RUNNER` | Label of the trusted runner approved to reach the app server. Leave unset while runner selection is pending. |

VPS 1 allows SSH from approved IP addresses. Copy the installer, its SSH handler, the friend's public key, and the dedicated CI public key to a private temporary directory on the app server. Run the installer there and clean up the temporary copies.

```sh
sudo bash install-github-actions-ssh.sh /path/to/friend.pub /path/to/github-actions-key.pub
```

The installer backs up the SSH configuration and preserves the existing `ubuntu` keys. The friend receives the normal `ubuntu` shell, which has administrator access. The CI key uses an OpenSSH forced command with `restrict`, including no SSH forwarding or interactive terminal. Store the matching CI private key only in `DOMROV_DEPLOY_SSH_KEY` in the `domrov-production` environment. Keep the personal and CI private keys separate.

After choosing a secure runner, allow its approved source IP to reach port `22` and set `DOMROV_DEPLOY_RUNNER` to its label. Run the workflow in `preflight` mode first. This verifies SSH against the pinned host key and checks the existing gateway. The environment is limited to the `main` branch. Protect `main`, restrict who can approve production deployments, and ensure pull-request jobs cannot run on a runner that has production network access.

To enable releases after an authorized runner passes preflight, install `github-actions-release.sh` as the root-owned executable `/usr/local/sbin/domrov-deploy-release` and enable `DOMROV_DEPLOY_ENABLED`. The handler rejects release commands until the executable is installed. The release helper checks that the requested commit is the current `main` revision and builds the candidate before syncing the application into `/opt/domrov`. It preserves the server runtime settings and database CA. Keep a copy of the previous release before enabling deployment. If activation fails, inspect the failed service and restore the last known-good release. Database recovery depends on any schema changes that ran during activation.

To revoke one user or automation credential, keep a working administrator session open and remove only that key's line from `/home/ubuntu/.ssh/authorized_keys`. The installer labels the new entries `domrov-friend-personal` and `domrov-github-actions`. List the current fingerprints with `sudo ssh-keygen -lf /home/ubuntu/.ssh/authorized_keys -E sha256`. Preserve ownership `ubuntu:ubuntu` and mode `0600`, then verify a fresh administrator login. For CI revocation, also remove or rotate the GitHub environment secret after removing the server key. Revoking a key blocks new connections. An existing SSH session must be ended separately.

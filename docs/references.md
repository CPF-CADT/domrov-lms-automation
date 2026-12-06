# DOMROV LMS — DevOps References

This bibliography is limited to DevOps, infrastructure, CI/CD, deployment, secrets management, reverse proxy, and observability technologies documented in the DOMROV repository. The references are formatted in a compact IEEE-style format for use in the project presentation and technical report.

**Access date for online documentation:** Dec. 6, 2026.

## References

[1] GitHub, “Understanding GitHub Actions,” *GitHub Actions Documentation*. [Online]. Available: https://docs.github.com/en/actions/get-started/understand-github-actions. [Accessed: Dec. 6, 2026].

[2] Docker, “Docker Compose,” *Docker Documentation*. [Online]. Available: https://docs.docker.com/compose/. [Accessed: Dec. 6, 2026].

[3] Docker, “Docker Buildx,” *Docker Documentation*. [Online]. Available: https://docs.docker.com/build/buildx/. [Accessed: Dec. 6, 2026].

[4] Docker, “Build and push Docker images,” *docker/build-push-action*. [Online]. Available: https://github.com/docker/build-push-action. [Accessed: Dec. 6, 2026].

[5] HashiCorp, “AWS Provider,” *Terraform Registry*. [Online]. Available: https://registry.terraform.io/providers/hashicorp/aws/latest/docs. [Accessed: Dec. 6, 2026].

[6] Red Hat, “Ansible Playbooks,” *Ansible Documentation*. [Online]. Available: https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html. [Accessed: Dec. 6, 2026].

[7] Red Hat, “Ansible Vault,” *Ansible Documentation*. [Online]. Available: https://docs.ansible.com/ansible/latest/vault_guide/index.html. [Accessed: Dec. 6, 2026].

[8] Amazon Web Services, “What is Amazon EC2?,” *Amazon EC2 User Guide*. [Online]. Available: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/concepts.html. [Accessed: Dec. 6, 2026].

[9] F5 NGINX, “Reverse Proxy,” *NGINX Documentation*. [Online]. Available: https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/. [Accessed: Dec. 6, 2026].

[10] Cloudflare, “Full (strict),” *SSL/TLS Documentation*. [Online]. Available: https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/. [Accessed: Dec. 6, 2026].

[11] Prometheus Authors, “Overview,” *Prometheus Documentation*. [Online]. Available: https://prometheus.io/docs/introduction/overview/. [Accessed: Dec. 6, 2026].

[12] Grafana Labs, “Grafana documentation,” *Grafana Documentation*. [Online]. Available: https://grafana.com/docs/grafana/latest/. [Accessed: Dec. 6, 2026].

[13] OpenTelemetry Authors, “Collector,” *OpenTelemetry Documentation*. [Online]. Available: https://opentelemetry.io/docs/collector/. [Accessed: Dec. 6, 2026].

[14] Infisical, “Secrets Management,” *Infisical Documentation*. [Online]. Available: https://infisical.com/docs/documentation/platform/secret-management. [Accessed: Dec. 6, 2026].

## Suggested placement in slide 24

Use two columns with seven references each:

- **Left column:** [1]–[7] — CI/CD, containerization, infrastructure as code, configuration management, and secrets encryption.
- **Right column:** [8]–[14] — cloud infrastructure, reverse proxy, TLS, monitoring, observability, and secrets management.

## Scope and accuracy note

These sources document technologies and practices found in the repository, including GitHub Actions workflows, Docker Compose, Docker Buildx image publishing, Terraform AWS infrastructure, Ansible deployment playbooks and Vault, AWS EC2, NGINX, Cloudflare TLS, Prometheus, Grafana, OpenTelemetry, and Infisical.

This bibliography intentionally excludes LMS platforms, programming assessment research, LLM evaluation, application frameworks, database concepts, payment standards, and other non-DevOps topics. A reference establishes the relevant tool's documented behavior; it does not independently prove that a DOMROV deployment or security control is correctly configured.

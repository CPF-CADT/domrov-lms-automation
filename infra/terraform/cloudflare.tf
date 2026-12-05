provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

resource "cloudflare_dns_record" "web" {
  for_each = toset([
    "domrov.me",
    "admin.domrov.me",
    "api.domrov.me",
    "grafana.domrov.me",
  ])

  zone_id = var.cloudflare_zone_id
  name    = each.value
  type    = "A"
  content = aws_eip.app.public_ip
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "database" {
  zone_id = var.cloudflare_zone_id
  name    = "db.domrov.me"
  type    = "A"
  content = aws_instance.database.private_ip
  proxied = false
  ttl     = 1
}

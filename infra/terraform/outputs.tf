output "app_public_ip" {
  description = "Stable IPv4 address for the public DNS records and SSH."
  value       = aws_eip.app.public_ip
}

output "app_private_ip" {
  description = "Private IPv4 address allowed to authenticate to PostgreSQL."
  value       = aws_instance.app.private_ip
}

output "database_private_ip" {
  description = "Private PostgreSQL address and SSH destination via the app server."
  value       = aws_instance.database.private_ip
}

output "database_public_ip" {
  description = "Public IPv4 address for direct SSH to the database instance; may change after a stop and start."
  value       = aws_instance.database.public_ip
}

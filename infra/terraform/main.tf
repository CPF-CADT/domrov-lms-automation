terraform {
  required_version = ">= 1.7.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region              = var.aws_region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project   = "domrov"
      ManagedBy = "terraform"
    }
  }
}

data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/noble/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

resource "aws_vpc" "domrov" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
}

resource "aws_internet_gateway" "domrov" {
  vpc_id = aws_vpc.domrov.id
}

resource "aws_subnet" "domrov" {
  vpc_id     = aws_vpc.domrov.id
  cidr_block = var.subnet_cidr
}

resource "aws_route_table" "internet" {
  vpc_id = aws_vpc.domrov.id
}

resource "aws_route" "internet" {
  route_table_id         = aws_route_table.internet.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.domrov.id
}

resource "aws_route_table_association" "domrov" {
  subnet_id      = aws_subnet.domrov.id
  route_table_id = aws_route_table.internet.id
}

resource "aws_security_group" "app" {
  name   = "domrov-app"
  vpc_id = aws_vpc.domrov.id
}

resource "aws_security_group" "database" {
  name   = "domrov-database"
  vpc_id = aws_vpc.domrov.id
}

resource "aws_vpc_security_group_ingress_rule" "web" {
  for_each          = toset(["80", "443"])
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = tonumber(each.key)
  to_port           = tonumber(each.key)
}

resource "aws_vpc_security_group_ingress_rule" "admin_ssh" {
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = var.admin_cidr
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
}

resource "aws_vpc_security_group_ingress_rule" "database_admin_ssh" {
  security_group_id = aws_security_group.database.id
  cidr_ipv4         = var.admin_cidr
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
}

resource "aws_vpc_security_group_ingress_rule" "database_from_app" {
  for_each                     = toset(["22", "5432"])
  security_group_id            = aws_security_group.database.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = tonumber(each.key)
  to_port                      = tonumber(each.key)
}

resource "aws_vpc_security_group_egress_rule" "outbound" {
  for_each          = { app = aws_security_group.app.id, database = aws_security_group.database.id }
  security_group_id = each.value
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

data "aws_key_pair" "admin" {
  key_name = var.ssh_key_name
}

removed {
  from = aws_key_pair.admin

  lifecycle {
    destroy = false
  }
}

resource "aws_instance" "app" {
  ami                         = data.aws_ssm_parameter.ubuntu.value
  instance_type               = var.app_instance_type
  subnet_id                   = aws_subnet.domrov.id
  private_ip                  = var.app_private_ip
  associate_public_ip_address = true
  vpc_security_group_ids      = [aws_security_group.app.id]
  key_name                    = data.aws_key_pair.admin.key_name

  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = var.app_root_volume_size
    encrypted   = true
  }

  lifecycle {
    # Preserve existing launch settings so retiring the bootstrap does not restart the host.
    ignore_changes = [ami, key_name, user_data]
  }

  tags       = { Name = "domrov-app" }
  depends_on = [aws_route_table_association.domrov, aws_route.internet, aws_vpc_security_group_egress_rule.outbound]
}

resource "aws_instance" "database" {
  ami                         = data.aws_ssm_parameter.ubuntu.value
  instance_type               = var.database_instance_type
  subnet_id                   = aws_subnet.domrov.id
  private_ip                  = var.database_private_ip
  associate_public_ip_address = true
  vpc_security_group_ids      = [aws_security_group.database.id]
  key_name                    = data.aws_key_pair.admin.key_name

  metadata_options {
    http_tokens = "required"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 40
    encrypted             = true
    delete_on_termination = false
  }

  lifecycle {
    # Preserve existing launch settings so retiring the bootstrap does not restart the host.
    ignore_changes = [ami, key_name, user_data]
  }

  tags       = { Name = "domrov-database" }
  depends_on = [aws_route_table_association.domrov, aws_route.internet, aws_vpc_security_group_egress_rule.outbound]
}

resource "aws_eip" "app" {
  domain   = "vpc"
  instance = aws_instance.app.id
}

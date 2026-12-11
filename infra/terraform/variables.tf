variable "aws_account_id" {
  description = "The approved 12-digit AWS account ID."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Provide the approved 12-digit AWS account ID."
  }
}

variable "aws_region" {
  description = "AWS region for this deployment."
  type        = string
  default     = "ap-southeast-1"
}

variable "vpc_cidr" {
  description = "IPv4 CIDR for the deployment VPC."
  type        = string
  default     = "10.48.0.0/16"

  validation {
    condition     = can(cidrnetmask(var.vpc_cidr))
    error_message = "Provide an IPv4 CIDR for the VPC."
  }
}

variable "subnet_cidr" {
  description = "IPv4 CIDR for the subnet within the deployment VPC."
  type        = string
  default     = "10.48.1.0/24"

  validation {
    condition     = can(cidrnetmask(var.subnet_cidr))
    error_message = "Provide an IPv4 CIDR for the subnet."
  }
}

variable "app_private_ip" {
  description = "App instance IPv4 address within the deployment subnet."
  type        = string
  default     = "10.48.1.10"

  validation {
    condition     = can(cidrnetmask("${var.app_private_ip}/32"))
    error_message = "Provide an IPv4 address for the app instance."
  }
}

variable "database_private_ip" {
  description = "Database instance IPv4 address within the deployment subnet."
  type        = string
  default     = "10.48.1.20"

  validation {
    condition     = can(cidrnetmask("${var.database_private_ip}/32"))
    error_message = "Provide an IPv4 address for the database instance."
  }
}

variable "app_instance_type" {
  description = "EC2 instance type for the app."
  type        = string
  default     = "c6i.xlarge"
}

variable "app_root_volume_size" {
  description = "Root EBS volume size for the application instance, in GiB."
  type        = number
  default     = 80

  validation {
    condition     = var.app_root_volume_size >= 40
    error_message = "app_root_volume_size must be at least 40 GiB."
  }
}

variable "database_instance_type" {
  description = "EC2 instance type for PostgreSQL."
  type        = string
  default     = "c6i.large"
}

variable "admin_cidr" {
  description = "IPv4 CIDR allowed to SSH to the app and database instances."
  type        = string

  validation {
    condition     = can(cidrnetmask(var.admin_cidr))
    error_message = "Provide a valid IPv4 CIDR, such as 192.0.2.10/32 or 0.0.0.0/0."
  }
}

variable "ssh_key_name" {
  description = "Name of an existing EC2 key pair in the deployment account and region."
  type        = string
  default     = "rag"
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone ID for domrov.me."
  type        = string

  validation {
    condition     = can(regex("^[a-fA-F0-9]{32}$", var.cloudflare_zone_id))
    error_message = "Provide the 32-character Cloudflare zone ID for domrov.me."
  }
}

variable "cloudflare_api_token" {
  description = "Cloudflare DNS Edit token. If omitted, the provider uses CLOUDFLARE_API_TOKEN."
  type        = string
  sensitive   = true
  default     = null
}

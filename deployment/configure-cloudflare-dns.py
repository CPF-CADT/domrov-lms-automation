#!/usr/bin/env python3
"""Set the public Domrov A records for a DNS-only HTTPS rollout."""

import argparse
import ipaddress
import json
import os
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def cloudflare_request(zone, token, path="", method="GET", data=None):
    request = Request(
        f"https://api.cloudflare.com/client/v4/zones/{zone}/dns_records{path}",
        method=method,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        data=json.dumps(data).encode() if data is not None else None,
    )
    try:
        with urlopen(request, timeout=20) as response:
            result = json.load(response)
    except HTTPError as error:
        raise RuntimeError(f"Cloudflare rejected {method} with HTTP {error.code}") from None
    except (URLError, TimeoutError):
        raise RuntimeError(f"Cloudflare request timed out or could not connect ({method})") from None
    if not result["success"]:
        raise RuntimeError(f"Cloudflare rejected {method}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app_public_ip", type=ipaddress.IPv4Address)
    parser.add_argument("hostnames", nargs=4, metavar="HOSTNAME")
    parser.add_argument("--apply", action="store_true", help="Apply the displayed changes")
    args = parser.parse_args()
    if not args.app_public_ip.is_global or args.app_public_ip.is_multicast:
        parser.error("Use the public IPv4 address of the app server.")
    hostname_pattern = r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]"
    if len(set(args.hostnames)) != 4 or any(
        len(name) > 253 or not re.fullmatch(hostname_pattern, name) for name in args.hostnames
    ):
        parser.error("Provide four distinct lowercase fully qualified hostnames.")

    zone = os.environ.get("CLOUDFLARE_ZONE_ID", "")
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not re.fullmatch("[0-9a-fA-F]{32}", zone) or not token:
        parser.error("Set CLOUDFLARE_ZONE_ID and a zone-scoped CLOUDFLARE_API_TOKEN.")

    address = str(args.app_public_ip)
    patches = []
    posts = []
    for name in args.hostnames:
        query = urlencode({"name.exact": name, "per_page": 100})
        response = cloudflare_request(zone, token, f"?{query}")
        records = response["result"]
        if response["result_info"]["total_pages"] > 1 or any(record["name"] != name for record in records):
            raise RuntimeError(f"Could not unambiguously inspect all records for {name}.")
        addresses = [record for record in records if record["type"] == "A"]
        if len(addresses) > 1 or any(record["type"] in {"AAAA", "CNAME", "NS"} for record in records):
            raise RuntimeError(f"Resolve existing A, AAAA, CNAME or NS conflicts for {name} first.")
        if not addresses:
            posts.append({"type": "A", "name": name, "content": address, "proxied": False, "ttl": 300})
            print(f"{name}: create DNS-only A record for {address}")
            continue

        record = addresses[0]
        if record["content"] == address and not record["proxied"]:
            print(f"{name}: already points to {address} via DNS only")
            continue
        patches.append({
            "id": record["id"], "type": "A", "name": name, "ttl": record["ttl"],
            "content": address, "proxied": False,
        })
        current_mode = "proxied" if record["proxied"] else "DNS only"
        print(f"{name}: {record['content']} ({current_mode}, TTL {record['ttl']}) -> {address} (DNS only)")

    if args.apply and (patches or posts):
        cloudflare_request(zone, token, "/batch", "POST", {"patches": patches, "posts": posts})
        print("Saved DNS changes. Allow time for public DNS to propagate.")
    elif not args.apply:
        print("Preview only. Pass --apply to save changes.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        sys.exit(str(error))

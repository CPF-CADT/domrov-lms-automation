#!/usr/bin/env bash
set -euo pipefail
set +x

if [[ $# -ne 1 || "$1" != ?*@?*.?* ]]; then
  echo "Usage: bash $0 admin@example.com" >&2
  exit 1
fi

cd /srv/domrov

read -r -s -p 'Admin password: ' admin_password </dev/tty
printf '\n' >/dev/tty
if [[ -z "$admin_password" ]]; then
  echo 'Password is required.' >&2
  exit 1
fi

printf '%s' "$admin_password" |
  docker compose --project-directory /srv/domrov \
    --env-file .env.production \
    -f infra/deploy/compose.prod.yml \
    exec -T user node -e '
const fs = require("node:fs");
const bcrypt = require("bcrypt");
const db = require("./dist/src/database/data-source.js").default;

async function main() {
  const email = process.argv[1].toLowerCase();
  const password = fs.readFileSync(0, "utf8");
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be at most 72 bytes for bcrypt.");
  }
  const hash = await bcrypt.hash(password, 10);
  await db.initialize();

  try {
    const rows = await db.query(
      `INSERT INTO "users"
         ("firstName", "lastName", "email", "password", "isVerified", "status", "role")
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT ("email") DO NOTHING
       RETURNING id, email, role`,
      ["DOMROV", "Admin", email, hash, true, "ACTIVE", "Admin"]
    );

    if (rows.length === 0) {
      throw new Error("This email already exists. No account changes were made.");
    }

    console.log(`Created ${rows[0].role} account ${rows[0].email} (ID ${rows[0].id}).`);
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
' -- "$1"

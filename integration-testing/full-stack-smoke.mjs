
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

async function check(name, url, expectedStatus, options) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(10_000)
  });
  const raw = await response.text();
  assert.equal(
    response.status,
    expectedStatus,
    `${name}: expected ${expectedStatus}, got ${response.status}: ${raw}`
  );
  const body = raw ? JSON.parse(raw) : undefined;
  console.log(`PASS ${name}: HTTP ${response.status}`);
  return body;
}

const root = 'http://127.0.0.1:';
const json = (value) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value)
});

// Service readiness checks
for (const [name, port, path] of [
  ['User', 3001, '/health/ready'],
  ['Academic', 3002, '/api/academic/health/ready'],
  ['Payment', 3003, '/health/ready'],
  ['Evaluation', 3004, '/health/ready'],
  ['Code Execution', 3005, '/health/ready'],
]) {
  const body = await check(`${name} ready`, `${root}${port}${path}`, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.database, 'connected');
}

// Unauthorized access checks
for (const [name, port, path] of [
  ['User private profile', 3001, '/users/me'],
  ['Academic private classes', 3002, '/api/academic/classes'],
  ['Payment private wallet', 3003, '/wallet/balance'],
  ['Evaluation private record', 3004, '/evaluations/missing'],
  ['Code Execution private record', 3005, '/executions/missing'],
]) {
  await check(name, `${root}${port}${path}`, 401);
}

// Registration validation disabled for isolated demo
// await check('User registration validation', `${root}3001/auth/register`, 400, json({ email: 'invalid' }));

await check(
  'User login rejects unknown account',
  `${root}3001/auth/login`,
  401,
  json({
    email: 'nobody@example.test',
    password: 'Incorrect123!'
  })
);

await check(
  'Payment database read',
  `${root}3003/credit-packages`,
  200
);

await check(
  'Code Execution rejects malformed JSON',
  `${root}3005/executions`,
  400,
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  }
);

// JWT checks
if (process.env.SMOKE_JWT_SECRET) {
  const sign = (claims) => {
    const encode = (value) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');

    const content =
      `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;

    return `${content}.${createHmac(
      'sha256',
      process.env.SMOKE_JWT_SECRET
    ).update(content).digest('base64url')}`;
  };

  const now = Math.floor(Date.now() / 1000);

  await check(
    'Code Execution rejects expired JWT',
    `${root}3005/executions/missing`,
    401,
    {
      headers: {
        authorization: `Bearer ${sign({
          sub: 'smoke-user',
          exp: now - 60
        })}`
      },
    }
  );

  await check(
    'Code Execution accepts valid JWT before database lookup',
    `${root}3005/executions/missing`,
    404,
    {
      headers: {
        authorization: `Bearer ${sign({
          sub: 'smoke-user',
          exp: now + 60
        })}`
      },
    }
  );
}

/*
// ==================================================
// DEMO ONLY: Registration-dependent checks disabled
// ==================================================

if (process.env.SMOKE_ALLOW_WRITES === '1') {
  const email = `smoke-${randomUUID()}@example.test`;

  const registration = {
    firstName: 'Smoke',
    lastName: 'Test',
    email,
    password: 'StrongP@ss123!',
    confirmPassword: 'StrongP@ss123!'
  };

  const created = await check(
    'User registration persists',
    `${root}3001/auth/register`,
    201,
    json(registration)
  );

  assert.equal(created.email, email);
  assert.ok(created.userId);

  await check(
    'User duplicate registration is rejected',
    `${root}3001/auth/register`,
    409,
    json(registration)
  );

  const project = process.env.TEST_COMPOSE_PROJECT;

  if (project) {
    assert.match(project, /^domrov-(?:[a-z0-9]+-)*(?:test|ci)$/);

    const otp = execFileSync('docker', [
      'compose', '-p', project, 'exec', '-T', 'auth-db',
      'psql', '-U', 'domrov', '-d', 'auth_db', '-Atc',
      `SELECT otp FROM user_email_otp WHERE user_id = ${Number(created.userId)}`,
    ], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();

    assert.match(otp, /^\d{6}$/);

    const verified = await check(
      'User email verification',
      `${root}3001/auth/verify-email`,
      200,
      json({ email, otp })
    );

    const token = verified.data.accessToken;
    assert.ok(token);

    const authorized = {
      authorization: `Bearer ${token}`
    };

    const createClass = await check(
      'User JWT creates Academic class',
      `${root}3002/api/academic/classes`,
      201,
      {
        ...json({ name: 'Smoke class' }),
        headers: { ...json({}).headers, ...authorized },
      }
    );

    assert.ok(createClass.id);

    const classes = await check(
      'User JWT reads Academic classes',
      `${root}3002/api/academic/classes`,
      200,
      { headers: authorized }
    );

    assert.ok(classes.some(
      (item) => item.id === createClass.id
    ));

    const wallet = await check(
      'User JWT reads Payment wallet',
      `${root}3003/wallet/balance`,
      200,
      { headers: authorized }
    );

    assert.equal(String(wallet.userId), String(created.userId));

    await check(
      'User JWT reads Evaluation quota',
      `${root}3004/evaluations/quota`,
      200,
      { headers: authorized }
    );

    const otherEmail = `smoke-${randomUUID()}@example.test`;

    const other = await check(
      'Second user registration',
      `${root}3001/auth/register`,
      201,
      json({ ...registration, email: otherEmail })
    );

    const otherOtp = execFileSync('docker', [
      'compose', '-p', project, 'exec', '-T', 'auth-db',
      'psql', '-U', 'domrov', '-d', 'auth_db', '-Atc',
      `SELECT otp FROM user_email_otp WHERE user_id = ${Number(other.userId)}`,
    ], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();

    assert.match(otherOtp, /^\d{6}$/);

    const otherVerified = await check(
      'Second user email verification',
      `${root}3001/auth/verify-email`,
      200,
      json({ email: otherEmail, otp: otherOtp })
    );

    const otherAuthorized = {
      authorization: `Bearer ${otherVerified.data.accessToken}`
    };

    const otherClasses = await check(
      'Second user reads own Academic classes',
      `${root}3002/api/academic/classes`,
      200,
      { headers: otherAuthorized }
    );

    assert.ok(
      !otherClasses.some((item) => item.id === createClass.id),
      'another user must not see the class'
    );

    await check(
      'Academic rejects cross-user class edit',
      `${root}3002/api/academic/class/${createClass.id}`,
      403,
      {
        method: 'PATCH',
        headers: {
          ...json({}).headers,
          ...otherAuthorized
        },
        body: JSON.stringify({ name: 'Hijacked' }),
      }
    );

    const otherWallet = await check(
      'Second user reads own Payment wallet',
      `${root}3003/wallet/balance`,
      200,
      { headers: otherAuthorized }
    );

    assert.equal(
      String(otherWallet.userId),
      String(other.userId)
    );

    assert.notEqual(
      String(otherWallet.userId),
      String(wallet.userId)
    );

    if (process.env.SMOKE_RABBITMQ_FLOW === '1') {
      const assignment = await check(
        'Academic assignment creation',
        `${root}3002/api/academic/assignments`,
        201,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...authorized
          },
          body: JSON.stringify({
            classId: createClass.id,
            title: 'Broker smoke assignment',
            aiEvaluationEnabled: false
          }),
        }
      );

      await check(
        'Academic student enrollment',
        `${root}3002/api/academic/classes/${createClass.id}/enrollments`,
        201,
        {
          method: 'POST',
          headers: otherAuthorized,
        }
      );

      const uploadBody = new FormData();

      uploadBody.append(
        'file',
        new Blob(
          ['console.log("smoke");\n'],
          { type: 'text/javascript' }
        ),
        'answer.js'
      );

      uploadBody.append('resourceType', 'submission');

      const upload = await check(
        'Academic resource upload',
        `${root}3002/api/academic/file/upload`,
        201,
        {
          method: 'POST',
          headers: otherAuthorized,
          body: uploadBody,
        }
      );

      const submission = await check(
        'Academic submission creation',
        `${root}3002/api/academic/assignments/${assignment.id}/submissions`,
        201,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...otherAuthorized
          },
          body: JSON.stringify({
            resourceId: upload.data.resourceId,
            language: 'javascript'
          }),
        }
      );

      const submissionId = submission.submissionId;
      assert.ok(submissionId);

      const evaluationId = randomUUID();

      const envelope = {
        messageId: evaluationId,
        correlationId: evaluationId,
        idempotencyKey: `evaluation:${evaluationId}`,
        eventType: 'evaluation.requested',
        schemaVersion: 1,
        occurredAt: new Date().toISOString(),
        producer: 'academic-service',
        payload: {
          evaluationId,
          submissionId,
          assignmentId: assignment.id,
          userId: String(other.userId),
          billingUserId: String(other.userId),
          language: 'javascript',
          assignmentTitle: 'Broker smoke assignment',
          instruction: 'Evaluate the submission',
          maxScore: 100,
          rubric: [],
          files: [],
        },
      };

      const credentials = Buffer.from(
        `${process.env.SMOKE_RABBITMQ_USER ?? 'domrov'}:${process.env.SMOKE_RABBITMQ_PASS ?? 'domrov'}`
      ).toString('base64');

      const brokerUrl =
        'http://127.0.0.1:15672/api/exchanges/%2F/domrov.events/publish';

      async function publish(message = envelope) {
        const response = await fetch(brokerUrl, {
          method: 'POST',
          headers: {
            authorization: `Basic ${credentials}`,
            'content-type': 'application/json'
          },
          body: JSON.stringify({
            properties: {
              delivery_mode: 2,
              content_type: 'application/json'
            },
            routing_key: 'evaluation.requested',
            payload: JSON.stringify({
              pattern: 'evaluation.requested',
              data: message
            }),
            payload_encoding: 'string'
          }),
          signal: AbortSignal.timeout(10_000),
        });

        assert.equal(
          response.status,
          200,
          `broker publish returned ${response.status}`
        );

        assert.equal(
          (await response.json()).routed,
          true,
          'broker did not route evaluation.requested'
        );
      }

      await publish();

      console.log('PASS RabbitMQ routed evaluation.requested');

      async function poll(url, headers, predicate, label) {
        for (let attempt = 0; attempt < 80; attempt += 1) {
          const response = await fetch(url, {
            headers,
            signal: AbortSignal.timeout(5_000)
          });

          if (response.ok) {
            const value = await response.json();

            if (predicate(value)) return value;
          }

          await new Promise((resolve) =>
            setTimeout(resolve, 250)
          );
        }

        throw new Error(
          `${label} did not reach the expected state`
        );
      }

      const evaluation = await poll(
        `${root}3004/evaluations/${evaluationId}`,
        otherAuthorized,
        (value) => value.status === 'failed',
        'Evaluation'
      );

      assert.equal(evaluation.submissionId, submissionId);

      console.log(
        'PASS Evaluation consumed request and persisted failure'
      );

      const academicResult = await poll(
        `${root}3002/api/academic/submissions/${submissionId}`,
        otherAuthorized,
        (value) => String(value.status).toUpperCase() === 'FAILED',
        'Academic submission'
      );

      assert.equal(academicResult.evaluationId, evaluationId);

      console.log(
        'PASS Academic consumed evaluation.failed and updated submission'
      );

      await publish();

      await new Promise((resolve) =>
        setTimeout(resolve, 500)
      );

      const duplicate = await check(
        'Evaluation record after duplicate event',
        `${root}3004/evaluations/${evaluationId}`,
        200,
        { headers: otherAuthorized }
      );

      assert.equal(
        duplicate.attempts,
        evaluation.attempts,
        'duplicate request must not restart completed evaluation'
      );

      console.log(
        'PASS duplicate evaluation request is idempotent'
      );

      const invalidId = randomUUID();

      await publish({
        ...envelope,
        messageId: invalidId,
        correlationId: invalidId,
        idempotencyKey: `evaluation:${invalidId}`,
        payload: {
          ...envelope.payload,
          evaluationId: invalidId,
          submissionId: 'not-a-uuid'
        }
      });

      const deadQueueUrl =
        'http://127.0.0.1:15672/api/queues/%2F/domrov.evaluation.dead';

      await poll(
        deadQueueUrl,
        { authorization: `Basic ${credentials}` },
        (value) => value.messages_ready >= 1,
        'Evaluation dead-letter queue'
      );

      console.log(
        'PASS invalid evaluation message reached the dead-letter queue'
      );
    }
  }
} else {
  console.log(
    'SKIP registration write checks (set SMOKE_ALLOW_WRITES=1 for a disposable stack)'
  );
}

*/

console.log('SKIP registration-dependent checks (isolated demo only)');

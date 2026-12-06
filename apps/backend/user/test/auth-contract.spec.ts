import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { load } = require('js-yaml') as { load: (source: string) => unknown }

type OpenApiDocument = {
  paths: Record<string, any>
  components: { schemas: Record<string, any> }
}

describe('Auth OpenAPI contract', () => {
  const document = load(
    readFileSync(
      resolve(__dirname, '../../../../contracts/auth/openapi.yaml'),
      'utf8',
    ),
  ) as OpenApiDocument

  it('documents the existing change-password request and response', () => {
    const operation = document.paths['/users/change-password'].post

    expect(operation.requestBody.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/ChangePasswordRequest',
    })
    expect(
      operation.responses['200'].content['application/json'].schema.properties
        .data,
    ).toEqual({ $ref: '#/components/schemas/ChangePasswordResponse' })
    expect(document.components.schemas.ChangePasswordResponse.required).toEqual(
      ['message'],
    )
    expect(
      operation.requestBody.content['application/json'].schema.$ref,
    ).not.toContain('BatchUserProfiles')
    expect(
      operation.responses['200'].content['application/json'].schema.properties,
    ).not.toHaveProperty('profiles')
  })

  it('describes only the safe UserProfile DTO fields', () => {
    const profile = document.components.schemas.UserProfile
    const fields = Object.keys(profile.properties)

    expect(fields).toEqual([
      'id',
      'email',
      'firstName',
      'lastName',
      'gender',
      'dob',
      'phoneNumber',
      'profilePictureUrl',
      'isVerified',
      'isTwoFactorEnable',
      'status',
      'role',
      'created_at',
      'updated_at',
    ])
    expect(profile.required).toEqual([
      'id',
      'email',
      'firstName',
      'lastName',
      'isVerified',
      'isTwoFactorEnable',
      'status',
      'role',
      'created_at',
      'updated_at',
    ])
    expect(fields).not.toEqual(
      expect.arrayContaining([
        'password',
        'refreshToken',
        'otp',
        'oauthAccounts',
      ]),
    )
  })
})

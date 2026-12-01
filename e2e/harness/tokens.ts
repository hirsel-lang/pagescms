// The harness's token issuer. Both dev Places verify EdDSA tokens of the issuer
// `https://pagescms-e2e.invalid` against the JWKS the harness writes into their `.e2e/` grant
// before `hirsel dev` starts (e2e/dev/*/main.hirsel). The key is made fresh for every run and
// never leaves this process.
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const ISSUER = 'https://pagescms-e2e.invalid'
const KID = 'e2e'
const LIFE_S = 3000

/** The audience a Place checks: the Directory's, or every Repo's. */
export type Audience = 'directory' | 'repo'

export interface Issuer {
  mint(audience: Audience, subject: string): string
}

function base64url(data: Buffer | string): string {
  return Buffer.from(data).toString('base64url')
}

function issuerOf(key: KeyObject): Issuer {
  return {
    mint(audience, subject) {
      const iat = Math.floor(Date.now() / 1000)
      const head = base64url(
        JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: KID }),
      )
      const body = base64url(
        JSON.stringify({
          iss: ISSUER,
          aud: audience,
          sub: subject,
          iat,
          exp: iat + LIFE_S,
        }),
      )
      const signature = sign(null, Buffer.from(`${head}.${body}`), key)
      return `${head}.${body}.${base64url(signature)}`
    },
  }
}

/** Makes a signing key and writes its JWKS to `<member>/.e2e/jwks.json` of each Place. */
export function createIssuer(members: readonly string[]): Issuer {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const jwk = publicKey.export({ format: 'jwk' })
  const jwks = JSON.stringify({
    keys: [{ ...jwk, kid: KID, alg: 'EdDSA', use: 'sig' }],
  })
  for (const member of members) {
    mkdirSync(join(member, '.e2e'), { recursive: true })
    writeFileSync(join(member, '.e2e', 'jwks.json'), jwks)
  }
  return issuerOf(privateKey)
}

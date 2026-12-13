import { createPublicKey } from "node:crypto";
import type { KeyPair } from "alchemy";
import * as Output from "alchemy/Output";
import * as Redacted from "effect/Redacted";

export const authEnv = (keys: KeyPair) => ({
  JWT_PRIVATE_KEY: keys.privateKey.pipe(
    Output.map((pem) => Redacted.make(Redacted.value(pem).trimEnd().replace(/\n/g, " "))),
  ),
  JWKS: keys.publicKey.pipe(
    Output.map((pem) =>
      JSON.stringify({ keys: [{ use: "sig", ...createPublicKey(pem).export({ format: "jwk" }) }] }),
    ),
  ),
});

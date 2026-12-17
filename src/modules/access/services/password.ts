import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(10).max(256),
});

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export async function makeVerifier(password: string) {
  const salt = randomBytes(24).toString("hex");
  return { salt, verifier: (await derive(password, salt)).toString("hex") };
}

export async function verify(password: string, salt: string, verifier: string) {
  return timingSafeEqual(
    await derive(password, salt),
    Buffer.from(verifier, "hex"),
  );
}

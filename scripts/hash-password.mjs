// Usage:
//   npm run hash-password              -> generates a new random password and prints it with its hash
//   npm run hash-password -- "my pass" -> hashes the given password
// Put the printed hash in AUTH_PASSWORD_HASH. Only the hash goes into env files, never the password.
import { randomBytes, randomInt, scrypt } from "node:crypto";

const N = 16384, r = 8, p = 1, keylen = 64;
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generate() {
  const group = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

const password = process.argv[2] || generate();
const salt = randomBytes(16);
scrypt(password, salt, keylen, { N, r, p }, (err, key) => {
  if (err) throw err;
  const hash = `scrypt:${N}:${r}:${p}:${salt.toString("base64url")}:${key.toString("base64url")}`;
  if (!process.argv[2]) console.log(`PASSWORD=${password}`);
  console.log(`AUTH_PASSWORD_HASH=${hash}`);
});

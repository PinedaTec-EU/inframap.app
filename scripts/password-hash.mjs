import {makeVerifier} from '../server/session.mjs';

if (process.stdin.isTTY) {
  console.error('Supply the password over stdin from a hidden prompt.');
  process.exitCode = 1;
} else {
  let password = '';
  process.stdin.setEncoding('utf8');
  for await (const part of process.stdin) password += part;
  console.log(await makeVerifier(password.replace(/\r?\n$/, '')));
}

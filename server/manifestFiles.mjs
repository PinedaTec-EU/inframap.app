import {randomBytes} from 'node:crypto';
import {lstat, mkdir, open, readdir, readFile, rename, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {parseDocument, stringify} from 'yaml';

const ownerPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const suffix = '.yaml';

function filename(repository) {
  // '@' cannot occur in a GitHub owner or repository slug.
  if (!ownerPattern.test(repository)) throw new Error('Invalid manifest owner');
  return repository.replace('/', '@') + suffix;
}

export function parseManifest(text) {
  const document = parseDocument(text, {schema:'core', uniqueKeys:true});
  if (document.errors.length || document.warnings.length) throw new Error('Invalid inventory YAML');
  return document.toJS({maxAliasCount:0});
}

export async function openManifestFiles(directory) {
  await mkdir(directory, {recursive:true, mode:0o700});
  if (!(await lstat(directory)).isDirectory()) throw new Error('Expected private manifest directory');

  async function load() {
    const documents = {};
    for (const entry of await readdir(directory, {withFileTypes:true})) {
      if (!entry.name.endsWith(suffix)) continue;
      const repository = entry.name.slice(0, -suffix.length).replace('@', '/');
      if (!entry.isFile() || filename(repository) !== entry.name) throw new Error('Invalid manifest file');
      documents[repository] = parseManifest(await readFile(join(directory, entry.name), 'utf8'));
    }
    return documents;
  }

  async function replace(repository, document) {
    const destination = join(directory, filename(repository));
    const temp = join(directory, '.pending-' + randomBytes(16).toString('hex'));
    const handle = await open(temp, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(stringify(document, {lineWidth:0}));
        await handle.sync();
      } finally {
        await handle.close();
      }
      // The rename is the only commit point. Never truncate a previously accepted file.
      await rename(temp, destination);
    } catch (error) {
      await unlink(temp).catch(()=>{});
      throw error;
    }
  }

  return {load, replace};
}

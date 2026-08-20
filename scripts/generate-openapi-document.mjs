import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { load } = require('js-yaml');
const source = resolve('docs/openapi-v1.yaml');
const target = resolve('apps/api/src/openapi/openapi-v1.json');
const document = load(readFileSync(source, 'utf8'));

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

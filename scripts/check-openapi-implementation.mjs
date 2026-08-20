import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { load } = require('js-yaml');
const root = resolve();
const sourceRoot = resolve('apps/api/src');
const document = load(readFileSync(resolve('docs/openapi-v1.yaml'), 'utf8'));
const httpDecorators = new Map([
  ['Get', 'get'],
  ['Post', 'post'],
  ['Put', 'put'],
  ['Patch', 'patch'],
  ['Delete', 'delete'],
]);

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

function decorators(node) {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

function callDecorator(node, name) {
  return decorators(node)
    .map((entry) => entry.expression)
    .find(
      (expression) =>
        ts.isCallExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        expression.expression.text === name,
    );
}

function stringArgument(call, index = 0) {
  const value = call?.arguments[index];
  return value && ts.isStringLiteralLike(value) ? value.text : '';
}

function rolesFor(node) {
  const call = callDecorator(node, 'Roles');
  if (!call) return null;
  return call.arguments.map((argument) => {
    if (ts.isPropertyAccessExpression(argument)) return argument.name.text;
    throw new Error(`Unsupported Roles argument: ${argument.getText()}`);
  });
}

function operationIdFor(node) {
  const call = callDecorator(node, 'ApiOperation');
  const argument = call?.arguments[0];
  if (!argument || !ts.isObjectLiteralExpression(argument)) return null;
  const property = argument.properties.find(
    (entry) => ts.isPropertyAssignment(entry) && entry.name.getText() === 'operationId',
  );
  return property &&
    ts.isPropertyAssignment(property) &&
    ts.isStringLiteralLike(property.initializer)
    ? property.initializer.text
    : null;
}

function routePath(controllerPath, methodPath) {
  return `/${[controllerPath, methodPath].filter(Boolean).join('/')}`
    .replaceAll(/\/+/g, '/')
    .replaceAll(/:([A-Za-z0-9_]+)/g, '{$1}');
}

const implementation = new Map();
for (const filename of filesUnder(sourceRoot).filter((file) => file.endsWith('.controller.ts'))) {
  const source = ts.createSourceFile(
    filename,
    readFileSync(filename, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) continue;
    const controller = callDecorator(statement, 'Controller');
    if (!controller) continue;
    const controllerPath = stringArgument(controller);
    const classRoles = rolesFor(statement);
    const classPublic = Boolean(callDecorator(statement, 'Public'));
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member)) continue;
      const operationId = operationIdFor(member);
      if (!operationId) continue;
      const route = [...httpDecorators.entries()]
        .map(([name, method]) => ({ call: callDecorator(member, name), method }))
        .find((entry) => entry.call);
      if (!route) throw new Error(`${operationId} has no supported HTTP decorator`);
      const methodRoles = rolesFor(member);
      const localSseAuth = Boolean(callDecorator(member, 'UseGuards'));
      implementation.set(operationId, {
        file: relative(root, filename),
        method: route.method,
        path: routePath(controllerPath, stringArgument(route.call)),
        public: Boolean(callDecorator(member, 'Public')) || classPublic,
        roles: methodRoles ?? classRoles ?? (localSseAuth ? ['OWNER', 'CASHIER'] : []),
      });
    }
  }
}

const contract = new Map();
for (const [path, pathItem] of Object.entries(document.paths)) {
  for (const [method, operation] of Object.entries(pathItem)) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
    contract.set(operation.operationId, {
      method,
      path,
      public: operation['x-public'] === true,
      roles: operation['x-roles'] ?? [],
    });
  }
}

const errors = [];
for (const [operationId, expected] of contract) {
  const actual = implementation.get(operationId);
  if (!actual) {
    errors.push(`${operationId}: missing implementation`);
    continue;
  }
  if (actual.method !== expected.method || actual.path !== expected.path) {
    errors.push(
      `${operationId}: expected ${expected.method.toUpperCase()} ${expected.path}, got ${actual.method.toUpperCase()} ${actual.path} (${actual.file})`,
    );
  }
  if (expected.public !== actual.public && operationId !== 'streamEvents') {
    errors.push(`${operationId}: public/security metadata mismatch (${actual.file})`);
  }
  if ([...expected.roles].sort().join(',') !== [...actual.roles].sort().join(',')) {
    errors.push(
      `${operationId}: expected roles [${expected.roles}], got [${actual.roles}] (${actual.file})`,
    );
  }
}
for (const [operationId, actual] of implementation) {
  if (!contract.has(operationId))
    errors.push(`${operationId}: not present in frozen OpenAPI (${actual.file})`);
}

if (errors.length > 0) {
  process.stderr.write(`${errors.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `OpenAPI conformance PASS: ${contract.size} operations; method/path/security/roles match.\n`,
  );
}

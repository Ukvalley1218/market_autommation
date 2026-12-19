/** Writes the documents that come straight from the code: API, database and permissions. Run with: npm run docs */
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { ROUTES } from '../src/app.js';
import { apiRoutes } from '../src/docs/routes.js';
import './permission-matrix.js';

const write = (name, lines) => writeFile(new URL(`../../docs/${name}`, import.meta.url), `${lines.join('\n')}\n`);

const routes = apiRoutes(ROUTES);
await write('API_DOCUMENTATION.md', [
  '# API', '', 'Made by `npm run docs` from the routes themselves. Do not edit by hand.', '',
  'Addresses start with `/api/v1`. In development, `/api/docs` shows the same list in a browser and can send requests.', '',
  '- **Signing in:** `POST /auth/login` returns an access token (send it as `Authorization: Bearer …`) and sets a refresh cookie that scripts cannot read.',
  '- **Answers:** `{ "data": …, "meta": … }`. Lists carry `meta.total`, `meta.page` and `meta.pageSize`.',
  '- **Errors:** `{ "error": { "code", "message", "details", "requestId" } }`. `422` names the fields to fix, `409` means someone else changed the record first or a rule forbids it, `403` means the permission is missing. Records you may not see answer `404`.',
  '- **Changing a record:** send back the `version` you read. A newer one on the server gives `409` instead of overwriting.',
  '- **Permission:** the permission a route needs. The scope of that permission then limits which records it touches. "Signed in" routes only return your own data or data limited by your permissions.', '',
  ...Object.entries(Object.groupBy(routes, (r) => r.group)).flatMap(([group, list]) => [`## ${group}`, '', '| Method | Address | Permission |', '|---|---|---|', ...list.map((r) => `| ${r.method.toUpperCase()} | \`${r.path}\` | ${r.permission ? `\`${r.permission}\`` : r.isOpen ? 'None' : 'Signed in'} |`), '']),
]);

const typeOf = (p) => {
  const inner = p.embeddedSchemaType ?? p.$embeddedSchemaType;
  if (p.instance === 'Array') return p.schema ? 'list of records' : `list of ${inner ? typeOf(inner) : 'values'}`;
  return p.options.ref ? `id of ${p.options.ref}` : p.instance === 'Embedded' ? 'record' : p.instance === 'ObjectId' ? 'id' : p.instance.toLowerCase();
};
const models = Object.values(mongoose.models).toSorted((a, b) => a.modelName.localeCompare(b.modelName));
await write('DATABASE_SCHEMA.md', [
  '# Database', '', 'Made by `npm run docs` from the Mongoose models. Do not edit by hand.', '',
  'MongoDB, running as a replica set because some changes use transactions. Every business record belongs to one `organization`. Dates are stored in UTC and shown in the organisation’s time zone.', '',
  ...models.flatMap((m) => {
    const fields = Object.entries(m.schema.paths).filter(([k]) => !['_id', '__v', 'createdAt', 'updatedAt'].includes(k));
    return [
      `## ${m.modelName}`, '', `Collection \`${m.collection.name}\`.${m.schema.options.timestamps ? ' Has `createdAt` and `updatedAt`.' : ''}`, '', '| Field | Type | Notes |', '|---|---|---|',
      ...fields.map(([k, p]) => `| \`${k}\` | ${typeOf(p)} | ${[p.isRequired && 'required', p.options.enum?.length && `one of: ${p.options.enum.filter(Boolean).join(', ')}`].filter(Boolean).join('; ')} |`), '',
      ...(m.schema.indexes().length ? ['Indexes:', '', ...m.schema.indexes().map(([keys, o]) => `- \`${JSON.stringify(keys)}\`${o.unique ? ', unique' : ''}${o.partialFilterExpression ? ', for some records only' : ''}${o.expireAfterSeconds !== undefined || o.expires ? ', removes old records' : ''}`), ''] : []),
    ];
  }),
]);
process.stdout.write(`Wrote ${routes.length} routes and ${models.length} collections\n`);
process.exit(0);

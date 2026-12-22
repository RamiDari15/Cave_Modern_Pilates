import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('../server/api.mjs', import.meta.url), 'utf8');
test('every single-class ID lookup supplies the studio date range', () => {
 const lookups = [...source.matchAll(/"request\.classIds": String\(classId\),([\s\S]*?)"request\.schedulingWindow"/g)];
 assert.equal(lookups.length, 3);
 for (const lookup of lookups) assert.match(lookup[1], /classLookupDateRange\(\)/);
});

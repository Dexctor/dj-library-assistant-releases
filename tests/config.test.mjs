import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('la version distribuée embarque les fichiers sans serveur',()=>{const c=JSON.parse(readFileSync('src-tauri/tauri.conf.json'));assert.equal(c.build.frontendDist,'../dist');assert.ok(!c.app.security.csp.includes('https:'));});

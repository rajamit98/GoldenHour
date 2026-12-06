import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, { required?: string[]; properties: Record<string, unknown> }>;
  firestore: Record<string, { schema: { $ref: string } }>;
};

test('firestore.rules starts with rules_version 2 and default-deny safety net', () => {
  assert.match(rulesText, /^rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('all collections declared in firebase-blueprint.json have explicit match blocks', () => {
  assert.ok('/users/{userId}' in blueprint.firestore);
  assert.ok('/trips/{tripId}' in blueprint.firestore);
  assert.ok('/trips/{tripId}/auditEvents/{eventId}' in blueprint.firestore);

  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/trips\/\{tripId\}/);
  assert.match(rulesText, /match \/auditEvents\/\{eventId\}/);
});

test('Dirty Dozen #1-#4: verified auth, owner-only PII isolation, no blanket reads or user scraping', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /match \/users\/\{userId\}[\s\S]*allow get: if isValidId\(userId\) && isOwner\(userId\);/);
  assert.match(rulesText, /match \/users\/\{userId\}[\s\S]*allow list: if false;/);
  assert.doesNotMatch(rulesText, /allow read:\s*if isSignedIn\(\);/);
  assert.doesNotMatch(rulesText, /allow list:\s*if isSignedIn\(\);/);
});

test('Dirty Dozen #5-#8: anti-shadow-field hasOnly, identity integrity, immutable fields, server timestamps', () => {
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /data\.ownerId == request\.auth\.uid/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
});

test('Dirty Dozen #9-#12: ID poisoning guard, bounded arrays, terminal state lock, Master Gate append-only auditEvents', () => {
  assert.match(rulesText, /function isValidId\(id\)[\s\S]*\^\[a-zA-Z0-9_\\\\-\]\+\$/);
  assert.match(rulesText, /isValidStringList\(data\.injuries, 15, 120\)/);
  assert.match(rulesText, /existing\(\)\.status == 'active'/);
  assert.match(rulesText, /incoming\(\)\.status == 'handover_complete'/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/trips\/\$\(tripId\)\)/);
  assert.match(rulesText, /match \/auditEvents\/\{eventId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
});

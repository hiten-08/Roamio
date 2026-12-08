import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXPENSE_CATEGORIES,
  SCHEMA_LIMITS,
  SUPPORTED_CURRENCIES,
  TRAVEL_MODES,
} from '../../types/tripsplit';

const ROOT_DIR = process.cwd();
const rulesText = fs.readFileSync(path.resolve(ROOT_DIR, 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(ROOT_DIR, 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<
    string,
    {
      properties: Record<
        string,
        {
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          enum?: string[];
        }
      >;
      required: string[];
    }
  >;
  firestore: Record<string, unknown>;
};

describe('Firestore Rules & Blueprint Static Security Audit', () => {
  it('enforces global default-deny catch-all at top of rules', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  });

  it('requires verified email and strict document IDs across writes', () => {
    expect(rulesText).toContain('return isSignedIn() && request.auth.token.email_verified == true;');
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain("code.matches('^[A-Z0-9]+$')");
  });

  it('isolates PII on /users and prevents enumeration on /invitations and /trips', () => {
    expect(rulesText).toMatch(/match \/users\/\{userId\} \{[\s\S]*?allow list: if false;/);
    expect(rulesText).toMatch(/match \/invitations\/\{inviteCode\} \{[\s\S]*?allow list: if false;/);
    expect(rulesText).toMatch(/match \/trips\/\{tripId\} \{[\s\S]*?allow list: if false;/);
  });

  it('binds subcollection list rules to resource.data.tripId / uid and prevents standalone invite exhaustion', () => {
    expect(rulesText).toContain('allow list: if isTripMember(tripId) && resource.data.tripId == tripId;');
    expect(rulesText).toContain('allow list: if isValidId(userId) && isOwner(userId) && resource.data.uid == request.auth.uid;');
    // Atomic invite-join coupling on both sides of the batch
    expect(rulesText).toContain(
      'existsAfter(/databases/$(database)/documents/trips/$(existing().tripId)/members/$(request.auth.uid))'
    );
    expect(rulesText).toContain(
      'getAfter(/databases/$(database)/documents/invitations/$(incoming().inviteCode)).data.useCount =='
    );
  });

  it('enforces active membership, markedBy, distinct parties, and sharesMinor key parity in rules', () => {
    const settlementBlock = rulesText.slice(
      rulesText.indexOf('match /settlements/{settlementId}'),
      rulesText.indexOf('match /activityLogs/{logId}')
    );
    const markedByMatches = settlementBlock.match(/incoming\(\)\.markedBy == request\.auth\.uid/g) ?? [];
    expect(markedByMatches.length).toBeGreaterThanOrEqual(2);
    expect(settlementBlock).toContain('isActiveTripMember(tripId)');
    expect(rulesText).toContain('data.fromMemberId != data.toMemberId');
    expect(rulesText).toContain('data.sharesMinor.keys().hasAll(data.participantMemberIds)');
    expect(rulesText).toContain('data.sharesMinor.keys().hasOnly(data.participantMemberIds)');
    expect(rulesText).toContain('incoming().currency == get(/databases/$(database)/documents/trips/$(tripId)).data.baseCurrency');

    const logBlock = rulesText.slice(rulesText.indexOf('match /activityLogs/{logId}'));
    expect(logBlock).toContain('isActiveTripMember(tripId)');
    expect(logBlock).toContain('allow update: if false;');
    expect(logBlock).toContain('allow delete: if false;');
  });

  it('keeps SCHEMA_LIMITS, enums, and blueprint schemas synchronized with firestore.rules', () => {
    expect(SCHEMA_LIMITS.TRIP_NAME_MAX).toBe(blueprint.entities.Trip.properties.name.maxLength);
    expect(SCHEMA_LIMITS.LOCATION_MAX).toBe(blueprint.entities.Trip.properties.origin.maxLength);
    expect(SCHEMA_LIMITS.DISPLAY_NAME_MAX).toBe(
      blueprint.entities.UserProfile.properties.displayName.maxLength
    );
    expect(SCHEMA_LIMITS.STOP_NOTES_MAX).toBe(blueprint.entities.Stop.properties.notes.maxLength);
    expect(SCHEMA_LIMITS.LEG_NOTES_MAX).toBe(blueprint.entities.RouteLeg.properties.notes.maxLength);
    expect(SCHEMA_LIMITS.EXPENSE_TITLE_MAX).toBe(
      blueprint.entities.Expense.properties.title.maxLength
    );
    expect(SCHEMA_LIMITS.EXPENSE_NOTES_MAX).toBe(
      blueprint.entities.Expense.properties.notes.maxLength
    );

    expect([...SUPPORTED_CURRENCIES]).toEqual(
      blueprint.entities.Trip.properties.baseCurrency.enum
    );
    expect([...EXPENSE_CATEGORIES]).toEqual(
      blueprint.entities.Expense.properties.category.enum
    );
    expect([...TRAVEL_MODES]).toEqual(
      blueprint.entities.RouteLeg.properties.travelMode.enum
    );

    expect(rulesText).toContain(`data.amountMinor <= ${SCHEMA_LIMITS.MAX_AMOUNT_MINOR}`);
    expect(rulesText).toContain(
      `data.participantMemberIds.size() <= ${SCHEMA_LIMITS.MAX_PARTICIPANTS}`
    );
  });

  it('documents every Firestore collection path in firebase-blueprint.json', () => {
    const expectedPaths = [
      '/users/{userId}',
      '/users/{userId}/tripRefs/{tripId}',
      '/invitations/{inviteCode}',
      '/trips/{tripId}',
      '/trips/{tripId}/members/{memberId}',
      '/trips/{tripId}/stops/{stopId}',
      '/trips/{tripId}/routeLegs/{legId}',
      '/trips/{tripId}/expenses/{expenseId}',
      '/trips/{tripId}/settlements/{settlementId}',
      '/trips/{tripId}/activityLogs/{logId}',
    ];
    expect(Object.keys(blueprint.firestore).sort()).toEqual(expectedPaths.sort());
  });
});

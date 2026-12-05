import assert from 'node:assert/strict';
import fs from 'node:fs';
import { IncomingMessage, ServerResponse } from 'node:http';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Duplex } from 'node:stream';
import test from 'node:test';
import type { Express, Request, Response } from 'express';
import { env } from '../src/config/env';
import { createApiApp } from '../src/index';
import { aiProxyRouter, createAiProxyRouter } from '../src/routes/aiProxy';
import { authRouter, createAuthRouter } from '../src/routes/auth';
import { createHospitalRouter, hospitalRouter } from '../src/routes/hospital';
import {
  requireAuth,
  requireHospitalStaff,
  requirePatientOnly,
  requirePatientOrLinkedDoctor,
} from '../src/middleware/auth';
import {
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from '../src/services/authService';
import {
  isUserInSleepWindow,
  processOverdueCheckIns,
  respondToCheckIn,
  scheduleCheckIn,
  startBackgroundScheduler,
} from '../src/services/checkinScheduler';
import {
  normalizePhoneE164,
  notifyFamilyContacts,
  sendWhatsAppMessage,
} from '../src/services/notifications';
import { buildPushMessage } from '../src/services/pushNotificationDelivery';
import { db, resetMemoryOrSqliteDb } from '../src/store/memoryStore';
import { seedDemoHospitalDataIfEmpty } from '../src/store/seedData';
import { getStore, setStore, SqliteStore } from '../src/store/sqliteStore';

function resetDb() {
  resetMemoryOrSqliteDb(':memory:');
}

function createMockRes() {
  const state: { statusCode: number; body: unknown } = { statusCode: 200, body: undefined };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

async function injectRequest(
  app: Express,
  opts: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: unknown;
  }
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; json: () => unknown; text: string }> {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    }) as Duplex & { remoteAddress?: string };
    socket.remoteAddress = '127.0.0.1';

    const req = new IncomingMessage(socket as never);
    req.method = opts.method.toUpperCase();
    req.url = opts.url;

    const payload =
      opts.body === undefined
        ? ''
        : typeof opts.body === 'string'
          ? opts.body
          : JSON.stringify(opts.body);
    const lowerHeaders: Record<string, string> = { host: '127.0.0.1' };
    for (const [k, v] of Object.entries(opts.headers || {})) {
      lowerHeaders[k.toLowerCase()] = v;
    }
    if (payload && !lowerHeaders['content-type']) {
      lowerHeaders['content-type'] = 'application/json';
    }
    if (payload) {
      lowerHeaders['content-length'] = String(Buffer.byteLength(payload));
    }
    req.headers = lowerHeaders;

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];

    res.write = ((chunk: string | Uint8Array) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    }) as never;

    res.end = ((chunk?: string | Uint8Array) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const text = Buffer.concat(chunks).toString('utf8');
      resolve({
        status: res.statusCode,
        headers: res.getHeaders() as Record<string, string | string[] | undefined>,
        text,
        json: () => (text ? JSON.parse(text) : undefined),
      });
      return res;
    }) as never;

    try {
      app(req, res);
      if (payload) req.push(payload);
      req.push(null);
    } catch (err) {
      reject(err);
    }
  });
}

test('SQLite store persists profiles, readings, notes, alerts, and SOS across reloads', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-sqlite-test-'));
  const dbFile = path.join(tempDir, 'persist.db');

  try {
    const store1 = new SqliteStore(dbFile);
    store1.saveHospital({
      id: 'h-test',
      name: 'Test Medical Center',
      type: 'hospital',
      country: 'SA',
      city: 'Riyadh',
      contactEmail: 'test-user-01@example.invalid',
      pairCode: 'TEST-2026',
    });
    store1.saveProfile(
      {
        id: 'p-persist',
        email: 'test-user-02@example.invalid',
        role: 'patient',
        name: 'Amina Saleh',
        phone: '+00000000001',
        age: 55,
        weight: 70,
        height: 165,
        conditions: ['hypertension'],
        medications: [],
        emergencyContacts: [
          {
            id: 'ec-1',
            name: 'Zaid',
            relation: 'Son',
            phone: '+00000000000',
            notifyOn: ['emergency'],
          },
        ],
        language: 'en',
        onboardingCompleted: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      hashPassword('SecretPass2026!')
    );
    store1.addReading({
      id: 'r-1',
      userId: 'p-persist',
      timestamp: '2026-12-01T08:00:00.000Z',
      bpSystolic: 145,
      bpDiastolic: 90,
      restingBpm: 76,
      source: 'manual',
      fastingStatus: 'not_fasting',
    });
    store1.addPhysicianNote({
      id: 'n-1',
      hospitalId: 'h-test',
      patientId: 'p-persist',
      authorId: 'staff-1',
      authorName: 'Dr. Nadia',
      note: 'Review sodium intake.',
      createdAt: '2026-12-01T09:00:00.000Z',
    });
    store1.addSosEvent({
      id: 'sos-1',
      userId: 'p-persist',
      alertId: 'al-sos-1',
      latitude: 24.7136,
      longitude: 46.6753,
      hospitalNotified: false,
      wsRecipientsCount: 0,
      deliveries: [],
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    store1.addFoodLog({
      id: 'f-1',
      userId: 'p-persist',
      timestamp: '2026-12-01T11:00:00.000Z',
      mealType: 'snack',
      customMealLabel: 'Post-Walk Fruit Bowl',
      items: [],
      totalCalories: 160,
      totalCarbs: 38,
      totalSodium: 15,
      totalSugar: 26,
      totalSaturatedFat: 0.5,
      source: 'manual',
    });
    store1.saveStaffAccount({
      id: 'staff-persist',
      email: 'test-user-03@example.invalid',
      passwordHash: hashPassword('InitStaffPass2026!'),
      name: 'Dr. Persist',
      title: 'Cardiologist',
      department: 'Cardiology',
      hospitalId: 'h-test',
      hospitalName: 'Test Medical Center',
      role: 'physician',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    store1.updateStaffAccount('staff-persist', {
      name: 'Dr. Persist Updated',
      email: 'test-user-04@example.invalid',
    });
    store1.updateStaffPassword('staff-persist', hashPassword('UpdatedStaffPass2026!'));
    store1.close();

    const store2 = new SqliteStore(dbFile);
    const loadedProfile = store2.getProfileByEmail('test-user-02@example.invalid');
    assert.ok(loadedProfile);
    assert.equal(loadedProfile.profile.phone, '+00000000001');
    assert.equal(verifyPassword('SecretPass2026!', loadedProfile.passwordHash!), true);
    assert.equal(store2.getHospitalByPairCode('kfsh-missing'), undefined);
    assert.equal(store2.getHospitalByPairCode('test-2026')?.id, 'h-test');
    assert.equal(store2.listReadings('p-persist').length, 1);
    assert.equal(store2.listReadings('p-persist')[0].bpSystolic, 145);
    assert.equal(store2.listPhysicianNotes('h-test', 'p-persist')[0].note, 'Review sodium intake.');
    assert.equal(store2.listSosEvents('p-persist')[0].latitude, 24.7136);
    assert.equal(store2.listFoodLogs('p-persist')[0].customMealLabel, 'Post-Walk Fruit Bowl');
    const loadedStaff = store2.getStaffById('staff-persist');
    assert.equal(loadedStaff?.name, 'Dr. Persist Updated');
    assert.equal(loadedStaff?.email, 'test-user-04@example.invalid');
    assert.equal(
      verifyPassword('UpdatedStaffPass2026!', loadedStaff!.passwordHash),
      true
    );
    store2.close();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('cryptographic password hashing and HMAC token verification enforce integrity and expiry', () => {
  const hash1 = hashPassword('StrongPass!2026');
  const hash2 = hashPassword('StrongPass!2026');
  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword('StrongPass!2026', hash1), true);
  assert.equal(verifyPassword('WrongPass!2026', hash1), false);
  assert.equal(verifyPassword('StrongPass!2026', 'invalid-hash'), false);

  const token = signAuthToken({
    sub: 'p-101',
    role: 'patient',
    email: 'test-user-05@example.invalid',
  });
  const verified = verifyAuthToken(token);
  assert.ok(verified);
  assert.equal(verified.sub, 'p-101');
  assert.equal(verified.role, 'patient');

  const parts = token.split('.');
  const tamperedToken = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -1)}X`;
  assert.equal(verifyAuthToken(tamperedToken), null);

  const expiredToken = signAuthToken({
    sub: 'p-101',
    role: 'patient',
    email: 'test-user-05@example.invalid',
    exp: Math.floor(Date.now() / 1000) - 60,
  });
  assert.equal(verifyAuthToken(expiredToken), null);
});

test('auth middleware blocks unauthenticated, cross-patient, cross-hospital, and unshared access', () => {
  resetDb();
  const store = getStore();
  store.saveHospital({
    id: 'h1',
    name: 'DHT',
    type: 'hospital',
    country: 'SA',
    city: 'Riyadh',
    contactEmail: 'test-user-06@example.invalid',
  });
  store.saveProfile({
    id: 'p-1',
    email: 'test-user-07@example.invalid',
    role: 'patient',
    name: 'Patient 1',
    age: 50,
    weight: 75,
    height: 170,
    conditions: ['hypertension'],
    medications: [],
    emergencyContacts: [],
    language: 'en',
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
  });
  store.linkHospitalPatient({
    hospitalId: 'h1',
    patientId: 'p-1',
    assignedAt: new Date().toISOString(),
    active: true,
  });
  store.createStaffAccount({
    id: 'staff-1',
    email: 'test-user-08@example.invalid',
    passwordHash: hashPassword('TestStaff2026!'),
    name: 'Dr. Test',
    title: 'Physician',
    department: 'Cardiology',
    hospitalId: 'h1',
    hospitalName: 'DHT',
    role: 'physician',
  });

  {
    const { res, state } = createMockRes();
    let called = false;
    requireAuth({ headers: {} } as Request, res, () => {
      called = true;
    });
    assert.equal(called, false);
    assert.equal(state.statusCode, 401);
  }

  {
    const { res, state } = createMockRes();
    let called = false;
    requirePatientOrLinkedDoctor(
      {
        auth: { sub: 'p-2', role: 'patient', email: 'test-user-09@example.invalid', exp: 9999999999 },
        params: { userId: 'p-1' },
      } as unknown as Request,
      res,
      () => {
        called = true;
      }
    );
    assert.equal(called, false);
    assert.equal(state.statusCode, 403);
  }

  {
    const { res, state } = createMockRes();
    let called = false;
    requirePatientOrLinkedDoctor(
      {
        auth: {
          sub: 'staff-h2',
          role: 'physician',
          hospitalId: 'h2',
          email: 'test-user-10@example.invalid',
          exp: 9999999999,
        },
        params: { userId: 'p-1' },
      } as unknown as Request,
      res,
      () => {
        called = true;
      }
    );
    assert.equal(called, false);
    assert.equal(state.statusCode, 403);
  }

  {
    const { res } = createMockRes();
    let called = false;
    requirePatientOrLinkedDoctor(
      {
        auth: {
          sub: 'staff-1',
          role: 'physician',
          hospitalId: 'h1',
          email: 'test-user-08@example.invalid',
          exp: 9999999999,
        },
        params: { userId: 'p-1' },
      } as unknown as Request,
      res,
      () => {
        called = true;
      }
    );
    assert.equal(called, true);

    const { res: res2, state: state2 } = createMockRes();
    let calledOnly = false;
    requirePatientOnly(
      {
        auth: {
          sub: 'staff-1',
          role: 'physician',
          hospitalId: 'h1',
          email: 'test-user-08@example.invalid',
          exp: 9999999999,
        },
        params: { userId: 'p-1' },
      } as unknown as Request,
      res2,
      () => {
        calledOnly = true;
      }
    );
    assert.equal(calledOnly, false);
    assert.equal(state2.statusCode, 403);

    const f = store.getOrInitFeatures('p-1');
    store.saveFeatureToggles({ ...f, hospitalSharing: false });
    const { res: res3, state: state3 } = createMockRes();
    let calledRevoked = false;
    requirePatientOrLinkedDoctor(
      {
        auth: {
          sub: 'staff-1',
          role: 'physician',
          hospitalId: 'h1',
          email: 'test-user-08@example.invalid',
          exp: 9999999999,
        },
        params: { userId: 'p-1' },
      } as unknown as Request,
      res3,
      () => {
        calledRevoked = true;
      }
    );
    assert.equal(calledRevoked, false);
    assert.equal(state3.statusCode, 403);
  }

  {
    const { res, state } = createMockRes();
    let called = false;
    requireHospitalStaff(
      {
        auth: {
          sub: 'staff-1',
          role: 'physician',
          hospitalId: 'h1',
          email: 'test-user-08@example.invalid',
          exp: 9999999999,
        },
        params: { hospitalId: 'h2' },
      } as unknown as Request,
      res,
      () => {
        called = true;
      }
    );
    assert.equal(called, false);
    assert.equal(state.statusCode, 403);
  }
});

test('WhatsApp falls back to Gmail email and never dispatches SMS', async () => {
  assert.equal(normalizePhoneE164('+00000000000'), '+00000000000');
  assert.equal(normalizePhoneE164('00966000000000'), '+966000000000');
  assert.equal(normalizePhoneE164('whatsapp:+00000000000'), '+00000000000');
  assert.equal(normalizePhoneE164('0500000000'), '+966500000000');
  assert.equal(normalizePhoneE164('+1 (202) 555-0123'), '+12025550123');

  const alert = {
    id: 'al-test',
    userId: 'u-1',
    level: 'emergency' as const,
    type: 'emergency' as const,
    message: 'Urgent SOS test',
    messageAr: 'يرجى التحقق من المريض فوراً.',
    channels: ['push' as const],
    hospitalNotified: false,
    familyNotified: false,
    createdAt: new Date().toISOString(),
  };
  const mapLink = 'https://maps.google.com/?q=24.7136,46.6753';
  const locationAlert = {
    ...alert,
    message: `${alert.message} | Location: ${mapLink}`,
    messageAr: `${alert.messageAr} الموقع: ${mapLink}`,
  };
  const contacts = [
    {
      id: 'ec-1',
      name: 'Noura',
      relation: 'Wife',
      phone: '+12025550123',
      whatsapp: '+12025550123',
      email: 'noura@example.invalid',
      notifyOn: ['emergency' as const],
    },
  ];

  const origFetch = globalThis.fetch;
  const prevWaToken = env.whatsappCloudToken;
  const prevWaPhoneId = env.whatsappPhoneNumberId;
  const prevTwSid = env.twilioAccountSid;
  const prevTwToken = env.twilioAuthToken;
  const prevPublicApiBaseUrl = env.publicApiBaseUrl;
  const prevWhatsAppTemplateName = env.whatsappTemplateName;
  const prevWhatsAppTemplateLanguage = env.whatsappTemplateLanguage;
  const prevWhatsAppTemplateIncludeAlert = env.whatsappTemplateIncludeAlert;
  const prevGmailClientId = env.gmailClientId;
  const prevGmailClientSecret = env.gmailClientSecret;
  const prevGmailRefreshToken = env.gmailRefreshToken;
  const prevGmailFromEmail = env.gmailFromEmail;

  try {
    env.whatsappCloudToken = '';
    env.whatsappPhoneNumberId = '';
    env.twilioAccountSid = '';
    env.twilioAuthToken = '';
    env.whatsappTemplateName = '';
    env.whatsappTemplateLanguage = 'en_US';
    env.whatsappTemplateIncludeAlert = false;
    env.gmailClientId = '';
    env.gmailClientSecret = '';
    env.gmailRefreshToken = '';
    env.gmailFromEmail = '';

    const unconfigured = await notifyFamilyContacts(contacts, alert, {
      whatsappEnabled: true,
      emailEnabled: true,
    });
    assert.equal(unconfigured.length, 2);
    assert.equal(unconfigured[0].channel, 'whatsapp');
    assert.equal(unconfigured[0].status, 'unconfigured_simulated');
    assert.equal(unconfigured[0].delivered, false);
    assert.equal(unconfigured[0].phone, '+12025550123');
    assert.ok(unconfigured[0].waMeLink?.startsWith('https://wa.me/12025550123?text='));
    assert.equal(unconfigured[1].channel, 'email');
    assert.equal(unconfigured[1].status, 'unconfigured_simulated');
    assert.equal(unconfigured[1].delivered, false);

    env.whatsappCloudToken = 'test-meta-token';
    env.whatsappPhoneNumberId = '123456789';
    env.twilioAccountSid = '';
    env.twilioAuthToken = '';
    env.whatsappTemplateName = '';
    env.whatsappTemplateLanguage = 'en_US';
    env.whatsappTemplateIncludeAlert = false;
    env.gmailClientId = '';
    env.gmailClientSecret = '';
    env.gmailRefreshToken = '';
    env.gmailFromEmail = '';

    let textPayload = '';
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      textPayload = String(init?.body ?? '');
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.test.001' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const waSuccess = await notifyFamilyContacts(contacts, alert, {
      whatsappEnabled: true,
      emailEnabled: true,
    });
    assert.equal(waSuccess.length, 1);
    assert.equal(waSuccess[0].status, 'accepted');
    assert.equal(waSuccess[0].delivered, false);
    assert.equal(waSuccess[0].providerId, 'wamid.test.001');
    assert.match(waSuccess[0].error || '', /delivery receipts are not configured/i);
    assert.deepEqual(JSON.parse(textPayload), {
      messaging_product: 'whatsapp',
      to: '12025550123',
      type: 'text',
      text: {
        body: [
          '🫀 تنبيه DHT (طارئ):',
          'يرجى التحقق من المريض فوراً.',
          '',
          'English:',
          '🫀 DHT Alert (EMERGENCY): Urgent SOS test',
        ].join('\n'),
      },
    });

    await notifyFamilyContacts([{ ...contacts[0] }], { ...alert, messageAr: undefined }, {
      whatsappEnabled: true,
      emailEnabled: false,
    });
    const fallbackText = JSON.parse(textPayload).text.body as string;
    assert.match(fallbackText, /يرجى مراجعة تفاصيل التنبيه باللغة الإنجليزية أدناه\./);
    assert.ok(fallbackText.indexOf('تنبيه DHT') < fallbackText.indexOf('English:'));

    let metaPayload = '';
    let metaUrl = '';
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      metaUrl = String(url);
      metaPayload = String(init?.body ?? '');
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.template.001' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
    env.whatsappTemplateName = 'hello_world';
    env.whatsappTemplateLanguage = 'en_US';
    env.whatsappTemplateIncludeAlert = false;
    const templateTest = await sendWhatsAppMessage('+12025550123', 'SOS test');
    assert.equal(templateTest.status, 'accepted');
    assert.equal(
      metaUrl,
      'https://graph.facebook.com/v25.0/123456789/messages'
    );
    assert.deepEqual(JSON.parse(metaPayload), {
      messaging_product: 'whatsapp',
      to: '12025550123',
      type: 'template',
      template: { name: 'hello_world', language: { code: 'en_US' } },
    });

    env.whatsappTemplateName = 'dht_emergency_alert';
    env.whatsappTemplateIncludeAlert = true;
    await sendWhatsAppMessage('+12025550123', 'Urgent SOS test');
    const alertTemplatePayload = JSON.parse(metaPayload) as {
      template: { components: { parameters: { text: string }[] }[] };
    };
    assert.equal(
      alertTemplatePayload.template.components[0]?.parameters[0]?.text,
      'Urgent SOS test'
    );

    env.whatsappTemplateIncludeAlert = false;
    const locationTemplateDelivery = await notifyFamilyContacts(contacts, locationAlert, {
      whatsappEnabled: true,
      emailEnabled: false,
    });
    assert.equal(locationTemplateDelivery.length, 1);
    assert.equal(locationTemplateDelivery[0].status, 'accepted');
    const locationTemplatePayload = JSON.parse(metaPayload) as {
      template: { components: { parameters: { text: string }[] }[] };
    };
    assert.match(
      locationTemplatePayload.template.components[0]?.parameters[0]?.text ?? '',
      /Location: https:\/\/maps\.google\.com\/\?q=24\.7136,46\.6753/
    );

    let callCount = 0;
    let gmailRequestBody = '';
    let gmailRequestUrl = '';
    const gmailAuthorizationHeaders: string[] = [];
    env.twilioAccountSid = 'AC_TEST';
    env.twilioAuthToken = 'auth_test';
    env.whatsappCloudToken = '';
    env.whatsappPhoneNumberId = '';
    env.whatsappTemplateName = '';
    env.whatsappTemplateIncludeAlert = false;
    env.gmailClientId = 'client-id';
    env.gmailClientSecret = 'client-secret';
    env.gmailRefreshToken = 'refresh-token';
    env.gmailFromEmail = 'alerts@example.com';
    env.publicApiBaseUrl = 'https://api.example.invalid/';
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      callCount++;
      if (String(url).includes('/messages/send')) {
        gmailRequestUrl = String(url);
        gmailAuthorizationHeaders.push(
          new Headers(init?.headers).get('Authorization') || ''
        );
      }
      if (callCount === 1) {
        return new Response(
          JSON.stringify({ message: 'WhatsApp template required' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (callCount === 2) {
        return new Response(JSON.stringify({ access_token: 'access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (callCount === 3) {
        return new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (callCount === 4) {
        return new Response(
          JSON.stringify({ access_token: 'refreshed-access-token', expires_in: 3600 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      gmailRequestBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ id: 'gmail-message-123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const waFailThenEmail = await notifyFamilyContacts(contacts, locationAlert, {
      whatsappEnabled: true,
      emailEnabled: true,
    });
    assert.equal(waFailThenEmail.length, 2);
    assert.equal(waFailThenEmail[0].status, 'failed');
    assert.equal(waFailThenEmail[0].delivered, false);
    assert.match(waFailThenEmail[0].error || '', /template/i);
    assert.equal(waFailThenEmail[1].channel, 'email');
    assert.equal(waFailThenEmail[1].status, 'accepted');
    assert.equal(waFailThenEmail[1].delivered, false);
    assert.equal(waFailThenEmail[1].providerId, 'gmail-message-123');
    assert.equal(callCount, 5);
    assert.deepEqual(gmailAuthorizationHeaders, [
      'Bearer access-token',
      'Bearer refreshed-access-token',
    ]);
    assert.equal(waFailThenEmail[1].email, 'noura@example.invalid');
    assert.equal(
      gmailRequestUrl,
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
    );
    const gmailRaw = JSON.parse(gmailRequestBody).raw as string;
    const decodedMessage = Buffer.from(gmailRaw, 'base64url').toString('utf8');
    assert.match(decodedMessage, /To: noura@example\.invalid/);
    const encodedSubject = decodedMessage.match(/Subject: =\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/)?.[1];
    assert.ok(encodedSubject);
    assert.equal(
      Buffer.from(encodedSubject, 'base64').toString('utf8'),
      'تنبيه صحي من DHT | DHT Health Alert'
    );
    const encodedBody = (decodedMessage.split('\r\n\r\n').at(1) || '').replace(/\r\n/g, '');
    const decodedBody = Buffer.from(encodedBody, 'base64').toString('utf8');
    assert.ok(decodedBody.indexOf('تنبيه DHT') < decodedBody.indexOf('English:'));
    assert.ok(decodedBody.indexOf('English:') < decodedBody.indexOf('Urgent SOS test'));
    assert.ok(decodedBody.includes(mapLink));
    assert.match(decodedBody, /يرجى التحقق من المريض فوراً/);

    const invalidRes = await sendWhatsAppMessage('12', 'hello');
    assert.equal(invalidRes.status, 'failed');
    assert.equal(invalidRes.delivered, false);
  } finally {
    globalThis.fetch = origFetch;
    env.whatsappCloudToken = prevWaToken;
    env.whatsappPhoneNumberId = prevWaPhoneId;
    env.twilioAccountSid = prevTwSid;
    env.twilioAuthToken = prevTwToken;
    env.publicApiBaseUrl = prevPublicApiBaseUrl;
    env.whatsappTemplateName = prevWhatsAppTemplateName;
    env.whatsappTemplateLanguage = prevWhatsAppTemplateLanguage;
    env.whatsappTemplateIncludeAlert = prevWhatsAppTemplateIncludeAlert;
    env.gmailClientId = prevGmailClientId;
    env.gmailClientSecret = prevGmailClientSecret;
    env.gmailRefreshToken = prevGmailRefreshToken;
    env.gmailFromEmail = prevGmailFromEmail;
  }
});

test('legacy feature settings disable SMS and enable email fallback during SQLite migration', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-email-feature-migration-'));
  const dbFile = path.join(tempDir, 'legacy-features.db');
  const legacyDb = new DatabaseSync(dbFile);
  legacyDb.exec(`
    CREATE TABLE feature_toggles (
      user_id TEXT PRIMARY KEY,
      health_connect_sync INTEGER NOT NULL,
      ai_predictions INTEGER NOT NULL,
      hospital_sharing INTEGER NOT NULL,
      emergency_checkin INTEGER NOT NULL,
      family_alerts_whatsapp INTEGER NOT NULL,
      family_alerts_sms INTEGER NOT NULL,
      hospital_alerts_whatsapp INTEGER NOT NULL,
      daily_reminders INTEGER NOT NULL,
      sleep_tracking INTEGER NOT NULL,
      nutrition_tracking INTEGER NOT NULL,
      ramadan_mode INTEGER NOT NULL,
      gemini_chat INTEGER NOT NULL
    );
    INSERT INTO feature_toggles VALUES ('legacy-user', 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1);
  `);
  legacyDb.close();

  const migratedStore = new SqliteStore(dbFile);
  assert.equal(migratedStore.getFeatureToggles('legacy-user')?.familyAlertsEmail, true);
  migratedStore.close();

  const migratedDb = new DatabaseSync(dbFile);
  const row = migratedDb
    .prepare('SELECT family_alerts_sms, family_alerts_email FROM feature_toggles WHERE user_id = ?')
    .get('legacy-user') as { family_alerts_sms: number; family_alerts_email: number };
  assert.equal(row.family_alerts_sms, 0);
  assert.equal(row.family_alerts_email, 1);
  migratedDb.close();
});

test('Twilio status callbacks require signatures, persist delivery, and do not regress terminal status', async () => {
  const previousPublicApiBaseUrl = env.publicApiBaseUrl;
  const previousTwilioAuthToken = env.twilioAuthToken;
  const store = new SqliteStore(':memory:');
  setStore(store);

  try {
    env.publicApiBaseUrl = 'https://api.example.invalid/';
    env.twilioAuthToken = 'test-callback-auth-token';

    const alert = {
      id: 'alert-callback',
      userId: 'patient-callback',
      level: 'emergency' as const,
      type: 'emergency' as const,
      message: 'Callback delivery test',
      channels: ['push' as const],
      hospitalNotified: false,
      familyNotified: false,
      createdAt: new Date().toISOString(),
    };
    store.addAlert(alert);
    store.saveNotificationDelivery({
      providerId: 'SM_TEST_CALLBACK',
      userId: alert.userId,
      alertId: alert.id,
      contactId: 'contact-callback',
      channel: 'sms',
      status: 'queued',
      familyContact: true,
    });

    const { app } = createApiApp({ enableScheduler: false });
    const callbackUrl = 'https://api.example.invalid/api/notifications/twilio/status';
    const makeRequest = async (
      status: string,
      signatureOverride?: string,
      providerId = 'SM_TEST_CALLBACK'
    ) => {
      const parameters = { MessageSid: providerId, MessageStatus: status };
      const signedPayload =
        callbackUrl +
        Object.keys(parameters)
          .sort()
          .map((key) => key + parameters[key as keyof typeof parameters])
          .join('');
      const signature =
        signatureOverride ??
        createHmac('sha1', env.twilioAuthToken).update(signedPayload).digest('base64');
      return injectRequest(app, {
        method: 'POST',
        url: '/api/notifications/twilio/status',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Twilio-Signature': signature,
        },
        body: new URLSearchParams(parameters).toString(),
      });
    };

    const raceAlert = { ...alert, id: 'alert-callback-race' };
    assert.equal((await makeRequest('delivered', undefined, 'SM_TEST_RACE')).status, 204);
    store.saveNotificationDelivery({
      providerId: 'SM_TEST_RACE',
      userId: raceAlert.userId,
      alertId: raceAlert.id,
      contactId: 'contact-callback',
      channel: 'sms',
      status: 'queued',
      familyContact: true,
    });
    store.addAlert(raceAlert);
    assert.equal(store.getAlertById(raceAlert.id)?.familyNotified, true);

    assert.equal((await makeRequest('delivered', 'invalid-signature')).status, 403);
    assert.equal((await makeRequest('pending')).status, 400);
    assert.equal((await makeRequest('delivered')).status, 204);
    assert.equal(store.getAlertById(alert.id)?.familyNotified, true);
    assert.equal(store.getAlertById(alert.id)?.familyNotifiedBy, 'Twilio delivery receipt');
    assert.equal((await makeRequest('sent')).status, 204);
    assert.equal(
      store.listNotificationDeliveryStatuses(alert.userId)[0]?.status,
      'delivered'
    );
  } finally {
    env.publicApiBaseUrl = previousPublicApiBaseUrl;
    env.twilioAuthToken = previousTwilioAuthToken;
    setStore(new SqliteStore(':memory:'));
  }
});

test('sleep-aware emergency check-in respects timezoneOffsetMinutes, pauses during sleep, and escalates honestly when missed', async () => {
  resetDb();

  db.profiles.set('u1', {
    id: 'u1',
    email: 'test-user-11@example.invalid',
    role: 'patient',
    name: 'Tariq',
    age: 58,
    weight: 82,
    height: 174,
    conditions: ['hypertension'],
    medications: [],
    emergencyContacts: [
      {
        id: 'c1',
        name: 'Sara',
        relation: 'Daughter',
        phone: '+00000000000',
        whatsapp: '+00000000000',
        notifyOn: ['emergency', 'critical'],
      },
    ],
    language: 'en',
    onboardingCompleted: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  });

  db.hospitals.set('h1', {
    id: 'h1',
    name: 'DHT',
    type: 'hospital',
    country: 'SA',
    city: 'Riyadh',
    contactEmail: 'test-user-12@example.invalid',
    contactWhatsapp: '+00000000000',
  });
  db.hospitalLinks.push({
    hospitalId: 'h1',
    patientId: 'u1',
    assignedAt: new Date().toISOString(),
    active: true,
  });

  const riyadhMidnightUtc = new Date('2026-12-01T21:00:00.000Z');
  const riyadhNoonUtc = new Date('2026-12-01T09:00:00.000Z');
  const pastGraceUtc = new Date('2026-12-01T09:25:00.000Z');

  const sleepConfig = {
    userId: 'u1',
    enabled: true,
    intervalHours: 4 as const,
    gracePeriodMinutes: 15,
    sleepAware: true,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    timezone: 'Asia/Riyadh',
    timezoneOffsetMinutes: 180,
    wakeUpCheckInEnabled: true,
    notifyFamilyOnMiss: true,
    notifyHospitalOnMiss: true,
    whatsappAlertEnabled: true,
  };
  db.checkInConfigs.set('u1', sleepConfig);

  assert.equal(isUserInSleepWindow(sleepConfig, riyadhMidnightUtc), true);
  assert.equal(isUserInSleepWindow(sleepConfig, riyadhNoonUtc), false);

  const sleepingEvent = scheduleCheckIn('u1', 'scheduled', riyadhMidnightUtc);
  assert.equal(sleepingEvent.pausedForSleep, true);

  const awakeEvent = scheduleCheckIn('u1', 'scheduled', riyadhNoonUtc);
  assert.equal(awakeEvent.pausedForSleep, false);

  const emitted: string[] = [];
  const { escalatedAlerts } = await processOverdueCheckIns('u1', pastGraceUtc, (hospId) => {
    emitted.push(hospId);
  });

  assert.equal(escalatedAlerts.length, 1);
  assert.equal(escalatedAlerts[0].familyNotified, false);
  assert.deepEqual(escalatedAlerts[0].channels, ['push']);
  assert.equal(escalatedAlerts[0].hospitalNotified, true);
  assert.deepEqual(emitted, ['h1']);
});

test('responding to check-in cancels escalation & background scheduler triggers wake-up and interval check-ins', async () => {
  resetDb();
  const t0 = new Date('2026-12-01T12:00:00.000Z');
  const tReply = new Date('2026-12-01T12:05:00.000Z');
  const tLate = new Date('2026-12-01T12:30:00.000Z');

  const ev = scheduleCheckIn('u2', 'scheduled', t0);
  const ack = respondToCheckIn('u2', ev.id, tReply);
  assert.ok(ack?.respondedAt);

  const { escalatedAlerts } = await processOverdueCheckIns('u2', tLate);
  assert.equal(escalatedAlerts.length, 0);

  getStore().saveCheckInConfig({
    userId: 'u-wake',
    enabled: true,
    intervalHours: 4,
    gracePeriodMinutes: 15,
    sleepAware: true,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    timezoneOffsetMinutes: 180,
    wakeUpCheckInEnabled: true,
    notifyFamilyOnMiss: true,
    notifyHospitalOnMiss: true,
    whatsappAlertEnabled: true,
  });
  scheduleCheckIn('u-wake', 'scheduled', new Date('2026-12-01T21:30:00.000Z'));

  const dueEvents: string[] = [];
  const scheduler = startBackgroundScheduler(
    {
      emitPatientCheckIn: (uid, event) => {
        dueEvents.push(`${uid}:${event.triggerReason}`);
      },
    },
    60_000
  );
  try {
    await scheduler.runTick(new Date('2026-12-02T05:00:00.000Z'));
    assert.ok(dueEvents.includes('u-wake:wake_up'));
    assert.ok(dueEvents.includes('u2:scheduled'));
  } finally {
    scheduler.stop();
  }
});

test('seedDemoHospitalDataIfEmpty populates the hospital demo cohort with consistent model histories', () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();

  const store = getStore();
  assert.equal(store.getHospitalByPairCode('KFSH-2026')?.id, 'h1');
  assert.equal(store.countStaffAccounts(), 4);
  assert.equal(store.countProfiles(), 6);
  assert.equal(store.getProfile('patient-demo-01'), undefined);

  for (const pid of ['p-101', 'p-102', 'p-103', 'p-104', 'p-105', 'p-106']) {
    assert.ok(store.getProfile(pid), `Missing seeded patient ${pid}`);
    assert.ok(
      store.isHospitalLinkedToPatient('h1', pid),
      `Patient ${pid} is not in the demo directory`
    );
    assert.ok(store.listReadings(pid).length >= 7, `Expected seeded readings for ${pid}`);
    assert.ok(store.listSleepSessions(pid).length >= 7, `Expected seeded sleep history for ${pid}`);
  }

  const ahmedPrediction = store.listPredictions('p-101').at(-1);
  const healthyPrediction = store.listPredictions('p-103').at(-1);
  const trainedPrediction = store.listPredictions('p-105').at(-1);
  assert.equal(ahmedPrediction?.healthScore, 16);
  assert.equal(healthyPrediction?.healthScore, 82);
  assert.equal(trainedPrediction?.healthScore, 54);
  assert.equal(trainedPrediction?.phase, 'personalized_lstm');
  assert.equal(trainedPrediction?.trainingDaysCount, 16);
  assert.equal(store.listReadings('p-105').length, 16);
  assert.equal(store.listSleepSessions('p-105').length, 16);

  seedDemoHospitalDataIfEmpty(store);
  assert.equal(store.listReadings('p-105').length, 16, 'Demo history backfill should be idempotent');

  for (const alertId of ['al-101', 'al-102', 'al-104']) {
    assert.ok(store.getAlertById(alertId), `Missing seeded alert ${alertId}`);
  }

  const ahmed = store.getProfileByEmail('patient1@example.invalid');
  assert.ok(ahmed?.passwordHash);
  assert.equal(verifyPassword('Patient2026!', ahmed.passwordHash), true);

  const testPatient = store.getProfileByEmail('patient2@example.invalid');
  assert.ok(testPatient?.passwordHash);
  assert.equal(verifyPassword('Patient2026!', testPatient.passwordHash), true);

  const nadia = store.getStaffByEmail('physician1@example.invalid');
  assert.ok(nadia);
  assert.equal(verifyPassword('DhtHospital2026!', nadia.passwordHash), true);
});

test('only super admins can read and update the hospital WhatsApp recipient number', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const store = getStore();
  const superAdmin = store
    .listStaffAccountsForHospital('h1')
    .find((staff) => staff.role === 'super_admin');
  const hospitalAdmin = store
    .listStaffAccountsForHospital('h1')
    .find((staff) => staff.role === 'hospital_admin');
  assert.ok(superAdmin);
  assert.ok(hospitalAdmin);

  const makeToken = (staff: typeof superAdmin) =>
    signAuthToken({
      sub: staff!.id,
      role: staff!.role,
      hospitalId: staff!.hospitalId,
      email: staff!.email,
    });
  const superAdminToken = makeToken(superAdmin);
  const hospitalAdminToken = makeToken(hospitalAdmin);
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  try {
    const initial = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/settings/whatsapp',
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(initial.status, 200);

    const forbidden = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/settings/whatsapp',
      headers: { Authorization: `Bearer ${hospitalAdminToken}` },
      body: { contactWhatsapp: '+201006256069' },
    });
    assert.equal(forbidden.status, 403);

    const updated = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/settings/whatsapp',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: { contactWhatsapp: '+201006256069' },
    });
    assert.equal(updated.status, 200);
    assert.equal((updated.json() as { contactWhatsapp: string }).contactWhatsapp, '+201006256069');
    assert.equal(store.getHospital('h1')?.contactWhatsapp, '+201006256069');

    const invalid = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/settings/whatsapp',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: { contactWhatsapp: '+00000000000' },
    });
    assert.equal(invalid.status, 400);

    const cleared = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/settings/whatsapp',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: { contactWhatsapp: '' },
    });
    assert.equal(cleared.status, 200);
    assert.equal(store.getHospital('h1')?.contactWhatsapp, undefined);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    resetDb();
  }
});

test('patients can register and remove only their own Android push devices', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const token = signAuthToken({
    sub: 'p-101',
    role: 'patient',
    email: 'test-user-05@example.invalid',
  });
  const { app, httpServer } = createApiApp({ enableScheduler: false });
  const deviceToken = 'fcm-device-token-for-patient-101-123456789';

  try {
    const forbidden = await injectRequest(app, {
      method: 'POST',
      url: '/api/users/p-102/push-devices',
      headers: { Authorization: `Bearer ${token}` },
      body: { token: deviceToken, platform: 'android' },
    });
    assert.equal(forbidden.status, 403);

    const registered = await injectRequest(app, {
      method: 'POST',
      url: '/api/users/p-101/push-devices',
      headers: { Authorization: `Bearer ${token}` },
      body: { token: deviceToken, platform: 'android' },
    });
    assert.equal(registered.status, 204);
    assert.equal(getStore().listPushDevices('p-101')[0]?.token, deviceToken);

    const removed = await injectRequest(app, {
      method: 'DELETE',
      url: '/api/users/p-101/push-devices',
      headers: { Authorization: `Bearer ${token}` },
      body: { token: deviceToken },
    });
    assert.equal(removed.status, 204);
    assert.deepEqual(getStore().listPushDevices('p-101'), []);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    resetDb();
  }
});

test('FCM notification payloads are localized and do not expose care-message content', () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const profile = getStore().getProfile('p-101');
  assert.ok(profile);
  const arabicProfile = { ...profile, language: 'ar' as const };
  const message = buildPushMessage(
    {
      kind: 'care_message',
      userId: 'p-101',
      hospitalId: 'h1',
      messageId: 'msg-1',
    },
    'fcm-device-token',
    arabicProfile
  );
  assert.equal(message.notification?.title, 'رسالة جديدة من فريق الرعاية');
  assert.equal(message.data?.kind, 'care_message');
  assert.equal(message.data?.hospitalId, 'h1');
  assert.equal(JSON.stringify(message).includes('content'), false);
});

test('patient demo login uses the seeded patient ID when its email is anonymized', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const store = getStore();
  const profile = store.getProfile('p-101');
  assert.ok(profile);
  store.saveProfile({ ...profile, email: 'anonymous+demo@example.invalid' });
  const { app, httpServer } = createApiApp({ enableScheduler: false });
  const previousDemoAuth = env.enableDemoAuth;

  try {
    env.enableDemoAuth = true;
    const login = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/demo-login',
      body: {},
    });
    assert.equal(login.status, 200);
    const response = login.json() as {
      profile: { id: string; email: string };
      token: string;
    };
    assert.equal(response.profile.id, 'p-101');
    assert.equal(response.profile.email, 'anonymous+demo@example.invalid');
    assert.equal(verifyAuthToken(response.token)?.sub, 'p-101');

    const selectedDemo = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/demo-login',
      body: { patientId: 'p-105' },
    });
    assert.equal(selectedDemo.status, 200);
    assert.equal(
      (selectedDemo.json() as { profile: { id: string } }).profile.id,
      'p-105'
    );

    const unknownDemo = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/demo-login',
      body: { patientId: 'p-999' },
    });
    assert.equal(unknownDemo.status, 400);

    env.enableDemoAuth = false;
    const disabled = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/demo-login',
      body: {},
    });
    assert.equal(disabled.status, 403);
  } finally {
    env.enableDemoAuth = previousDemoAuth;
    httpServer.close();
    resetDb();
  }
});

test('in-process Express API covers auth, RBAC, CORS, contacts, ping-family, AI proxy, SOS, check-ins, and alerts', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  const origFetch = globalThis.fetch;
  const prevAiKey = env.aiInternalKey;

  try {
    // CORS: allowed dev origin vs disallowed unknown origin
    const allowedCors = await injectRequest(app, {
      method: 'GET',
      url: '/health',
      headers: { Origin: 'http://localhost:3001' },
    });
    assert.equal(allowedCors.status, 200);
    assert.equal(allowedCors.headers['access-control-allow-origin'], 'http://localhost:3001');

    const blockedCors = await injectRequest(app, {
      method: 'GET',
      url: '/health',
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(blockedCors.headers['access-control-allow-origin'], undefined);

    // Unauthenticated hospital route -> 401
    const unauth = await injectRequest(app, { method: 'GET', url: '/api/hospitals/h1/patients' });
    assert.equal(unauth.status, 401);

    // Demo login works when enableDemoAuth is true, blocked when false
    const demoLoginRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/demo-login',
      body: { email: 'physician1@example.invalid' },
    });
    assert.equal(demoLoginRes.status, 200);
    const { token: staffToken } = demoLoginRes.json() as { token: string };

    const prevDemo = env.enableDemoAuth;
    env.enableDemoAuth = false;
    const disabledDemo = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/demo-login',
      body: {},
    });
    env.enableDemoAuth = prevDemo;
    assert.equal(disabledDemo.status, 403);

    // Patient registration with KFSH-2026 + contacts add/delete + mass assignment rejection
    const reg = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-14@example.invalid',
        password: 'MyPassword2026!',
        name: 'Kareem Al-Harthi',
        phone: '+00000000001',
        pairCode: 'KFSH-2026',
        conditions: ['hypertension'],
      },
    });
    assert.equal(reg.status, 201);
    const { profile, token: patientToken } = reg.json() as {
      profile: { id: string; phone: string };
      token: string;
    };
    assert.equal(profile.phone, '+00000000001');

    // Add & delete contact
    const addContact = await injectRequest(app, {
      method: 'POST',
      url: `/api/auth/profile/${profile.id}/contacts`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { name: 'Aisha', relation: 'Wife', phone: '+00000000000' },
    });
    assert.equal(addContact.status, 201);
    const addedContact = addContact.json() as { contact: { id: string; phone: string } };
    assert.equal(addedContact.contact.phone, '+00000000000');

    // Invalid intervalHours rejected; unknown keys stripped cleanly
    const badCheckinCfg = await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${profile.id}/checkin/config`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { intervalHours: 99 },
    });
    assert.equal(badCheckinCfg.status, 400);

    const featurePatch = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/users/${profile.id}/features`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { sleepTracking: false, role: 'hospital_admin' },
    });
    assert.equal(featurePatch.status, 200);
    const featureBody = featurePatch.json() as { features: Record<string, unknown> };
    assert.equal(featureBody.features.sleepTracking, false);
    assert.equal(featureBody.features.role, undefined);

    // Pending check-ins endpoint
    const trigRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/users/${profile.id}/checkin/trigger`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { triggerReason: 'critical_reading' },
    });
    assert.equal(trigRes.status, 201);

    const pendingRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/users/${profile.id}/checkins/pending`,
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(pendingRes.status, 200);
    assert.equal((pendingRes.json() as { pending: unknown[] }).pending.length, 1);

    // AI proxy forwards X-Internal-Key and persists FoodLog to SQLite
    env.aiInternalKey = 'secret-ai-key';
    let capturedInternalKey: string | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const hdrs = init?.headers as Record<string, string> | undefined;
      capturedInternalKey = hdrs?.['X-Internal-Key'] ?? null;
      return new Response(
        JSON.stringify({
          total_calories: 510,
          total_carbs: 48,
          total_sodium: 490,
          total_sugar: 7,
          total_saturated_fat: 10,
          ai_impact_note: 'Balanced grilled meal for hypertension.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const mealRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${profile.id}/analyze-meal`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { description: 'Grilled chicken salad', mealType: 'lunch' },
    });
    assert.equal(mealRes.status, 201);
    assert.equal(capturedInternalKey, 'secret-ai-key');
    assert.equal((mealRes.json() as { liveAi: boolean }).liveAi, true);
    assert.equal(getStore().listFoodLogs(profile.id).length, 1);

    // Doctor cannot call patient-only AI chat -> 403
    const docAiBlocked = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${profile.id}/chat`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Hello' },
    });
    assert.equal(docAiBlocked.status, 403);

    // SOS dispatch by patient
    const sosRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/sos/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { latitude: 24.7136, longitude: 46.6753, note: 'Chest tightness' },
    });
    assert.equal(sosRes.status, 201);
    const sosBody = sosRes.json() as {
      wsRecipientsCount: number;
      deliveries: unknown[];
      alert: { messageAr: string; message: string };
    };
    assert.equal(sosBody.wsRecipientsCount, 0);
    assert.ok(sosBody.deliveries.length >= 1);
    assert.match(sosBody.alert.messageAr, /تم تفعيل نداء الطوارئ/);
    assert.match(sosBody.alert.messageAr, /ملاحظة: Chest tightness/);
    assert.match(sosBody.alert.message, /Note: Chest tightness/);
    assert.match(
      sosBody.alert.message,
      /Location: https:\/\/maps\.google\.com\/\?q=24\.7136,46\.6753/
    );
    assert.match(
      sosBody.alert.messageAr,
      /الموقع: https:\/\/maps\.google\.com\/\?q=24\.7136,46\.6753/
    );

    // Hospital list patients returns timeline + notes; ping-family returns deliveries
    const listRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/patients',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = listRes.json() as {
      patients: { userId: string; timeline: unknown[]; notes: unknown[] }[];
    };
    const p101 = listBody.patients.find((p) => p.userId === 'p-101');
    assert.ok(p101);
    assert.ok(p101.timeline.length >= 7);
    assert.ok(p101.notes.length >= 1);

    const pingRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Please confirm Kareem is okay.' },
    });
    assert.equal(pingRes.status, 200);
    assert.equal((pingRes.json() as { anySent: boolean }).anySent, false);

    // Cross-hospital alert acknowledge blocked (403); owning hospital succeeds (200)
    const h2Token = signAuthToken({
      sub: 'staff-other',
      role: 'physician',
      hospitalId: 'h2',
      email: 'test-user-10@example.invalid',
    });
    const ackCross = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/alerts/al-104/acknowledge',
      headers: { Authorization: `Bearer ${h2Token}` },
    });
    assert.equal(ackCross.status, 403);

    const ackOk = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/alerts/al-104/acknowledge',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(ackOk.status, 200);
    assert.equal(
      (ackOk.json() as { alert: { acknowledgedBy: string } }).alert.acknowledgedBy,
      'Dr. Nadia Kareem'
    );

    // Delete contact
    const delContact = await injectRequest(app, {
      method: 'DELETE',
      url: `/api/auth/profile/${profile.id}/contacts/${addedContact.contact.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(delContact.status, 200);
  } finally {
    globalThis.fetch = origFetch;
    env.aiInternalKey = prevAiKey;
    httpServer.close();
  }
});

test('HTTP loopback socket integration: auth, Health Connect, SOS dispatch, intake, and reports', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { httpServer } = createApiApp({ enableScheduler: false });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const unauthHospital = await fetch(`${baseUrl}/api/hospitals/h1/patients`);
    assert.equal(unauthHospital.status, 401);

    const regRes = await fetch(`${baseUrl}/api/auth/patient/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'test-user-15@example.invalid',
        password: 'LaylaPassword2026!',
        name: 'Layla Al-Malki',
        phone: '+00000000002',
        age: 45,
        weight: 68,
        height: 165,
        conditions: ['diabetes'],
        pairCode: 'KFSH-2026',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as {
      profile: { id: string };
      token: string;
    };

    const refreshedAuthRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${regJson.token}` },
    });
    assert.equal(refreshedAuthRes.status, 200);
    const refreshedAuth = (await refreshedAuthRes.json()) as { token: string };
    assert.ok(refreshedAuth.token);

    const healthConnectPayload = {
      detectedNutritionApp: 'MyFitnessPal',
      readings: [
        {
          sourceRecordId: 'bp-record-1',
          bpSystolic: 118,
          bpDiastolic: 76,
          restingBpm: 68,
          steps: 6500,
        },
      ],
      sleepSessions: [
        {
          sourceRecordId: 'sleep-record-1',
          startTime: '2026-11-30T23:00:00Z',
          endTime: '2026-12-01T06:45:00Z',
          durationMinutes: 465,
          efficiencyPercent: 90,
        },
      ],
      foodLogs: [
        {
          sourceRecordId: 'food-record-1',
          mealType: 'breakfast',
          totalCalories: 350,
          totalCarbs: 40,
          totalSodium: 300,
          totalSugar: 6,
          totalSaturatedFat: 4,
        },
      ],
    };
    const syncRequest = () => fetch(
      `${baseUrl}/api/health-data/${regJson.profile.id}/sync-health-connect`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify(healthConnectPayload),
      }
    );
    const syncRes = await syncRequest();
    assert.equal(syncRes.status, 200);
    const syncBody = (await syncRes.json()) as {
      hasExternalNutritionApp: boolean;
      externalNutritionAppName: string;
    };
    assert.equal(syncBody.hasExternalNutritionApp, true);
    assert.equal(syncBody.externalNutritionAppName, 'MyFitnessPal');

    const repeatedSyncRes = await syncRequest();
    assert.equal(repeatedSyncRes.status, 200);
    const overviewRes = await fetch(
      `${baseUrl}/api/health-data/${regJson.profile.id}/overview`,
      { headers: { Authorization: `Bearer ${regJson.token}` } }
    );
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as {
      readings: { id: string }[];
      sleepSessions: { id: string }[];
      foodLogs: { id: string }[];
    };
    assert.deepEqual(overview.readings.map((reading) => reading.id), [
      `health-connect:${regJson.profile.id}:bp-record-1`,
    ]);
    assert.deepEqual(overview.sleepSessions.map((session) => session.id), [
      `health-connect:${regJson.profile.id}:sleep-record-1`,
    ]);
    assert.deepEqual(overview.foodLogs.map((log) => log.id), [
      `health-connect:${regJson.profile.id}:food-record-1`,
    ]);

    const loginRes = await fetch(`${baseUrl}/api/auth/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'physician1@example.invalid',
        password: 'DhtHospital2026!',
      }),
    });
    assert.equal(loginRes.status, 200);
    const { token: staffToken } = (await loginRes.json()) as { token: string };

    const reportRes = await fetch(
      `${baseUrl}/api/hospitals/h1/patients/${regJson.profile.id}/report`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ scope: 'full', locale: 'en' }),
      }
    );
    assert.equal(reportRes.status, 200);
    const reportJson = (await reportRes.json()) as {
      report: { patientId: string; patientName: string; summaryTitle: string; executiveSummary: string };
    };
    assert.equal(reportJson.report.patientId, regJson.profile.id);
    assert.equal(reportJson.report.patientName, 'Layla Al-Malki');
    assert.ok(reportJson.report.summaryTitle.trim().length > 5);
    assert.ok(reportJson.report.executiveSummary.trim().length > 10);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('staff profile/password management, patient self-edit/password, hospital patient edit, and custom food logging', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  const origFetch = globalThis.fetch;
  try {
    // 1. Staff GET /api/auth/staff/me, PATCH /api/auth/staff/me, POST /api/auth/staff/change-password
    const staffLoginRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: {
        email: 'physician1@example.invalid',
        password: 'DhtHospital2026!',
      },
    });
    assert.equal(staffLoginRes.status, 200);
    const { token: initialStaffToken } = staffLoginRes.json() as { token: string };

    const staffMeRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/auth/staff/me',
      headers: { Authorization: `Bearer ${initialStaffToken}` },
    });
    assert.equal(staffMeRes.status, 200);
    assert.equal(
      (staffMeRes.json() as { staff: { email: string } }).staff.email,
      'physician1@example.invalid'
    );

    // Email conflict -> 409
    const staffConflictRes = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/auth/staff/me',
      headers: { Authorization: `Bearer ${initialStaffToken}` },
      body: { email: 'physician2@example.invalid' },
    });
    assert.equal(staffConflictRes.status, 409);

    // Valid PATCH ignores immutable id/role/hospitalId, normalizes email, returns refreshed token
    const staffPatchRes = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/auth/staff/me',
      headers: { Authorization: `Bearer ${initialStaffToken}` },
      body: {
        id: 'staff-hijack',
        role: 'health_authority',
        hospitalId: 'h999',
        name: '  Dr. Nadia Al-Kareem  ',
        title: 'Senior Chief Cardiologist',
        department: 'Preventive Cardiology',
        email: '  test-user-16@example.invalid ',
      },
    });
    assert.equal(staffPatchRes.status, 200);
    const staffPatchBody = staffPatchRes.json() as {
      staff: {
        id: string;
        role: string;
        hospitalId: string;
        name: string;
        title: string;
        department: string;
        email: string;
      };
      token: string;
    };
    assert.equal(staffPatchBody.staff.id, 'staff-1');
    assert.equal(staffPatchBody.staff.role, 'physician');
    assert.equal(staffPatchBody.staff.hospitalId, 'h1');
    assert.equal(staffPatchBody.staff.name, 'Dr. Nadia Al-Kareem');
    assert.equal(staffPatchBody.staff.title, 'Senior Chief Cardiologist');
    assert.equal(staffPatchBody.staff.department, 'Preventive Cardiology');
    assert.equal(staffPatchBody.staff.email, 'test-user-16@example.invalid');
    assert.ok(staffPatchBody.token);

    // Refreshed token accepted by /api/auth/staff/me
    const staffMeRefreshed = await injectRequest(app, {
      method: 'GET',
      url: '/api/auth/staff/me',
      headers: { Authorization: `Bearer ${staffPatchBody.token}` },
    });
    assert.equal(staffMeRefreshed.status, 200);
    assert.equal(
      (staffMeRefreshed.json() as { staff: { email: string } }).staff.email,
      'test-user-16@example.invalid'
    );

    // Staff password change: wrong current password -> 401
    const staffBadPwRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/change-password',
      headers: { Authorization: `Bearer ${staffPatchBody.token}` },
      body: { currentPassword: 'WrongPassword1!', newPassword: 'NewStaffPass2026!' },
    });
    assert.equal(staffBadPwRes.status, 401);

    // Staff password change succeeds, then login works with new password & updated email
    const staffGoodPwRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/change-password',
      headers: { Authorization: `Bearer ${staffPatchBody.token}` },
      body: { currentPassword: 'DhtHospital2026!', newPassword: 'NewStaffPass2026!' },
    });
    assert.equal(staffGoodPwRes.status, 200);
    assert.deepEqual(staffGoodPwRes.json(), { updated: true });

    const staffOldPwLogin = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: {
        email: 'test-user-16@example.invalid',
        password: 'DhtHospital2026!',
      },
    });
    assert.equal(staffOldPwLogin.status, 401);

    const staffNewPwLogin = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: {
        email: 'test-user-16@example.invalid',
        password: 'NewStaffPass2026!',
      },
    });
    assert.equal(staffNewPwLogin.status, 200);
    const { token: freshStaffToken } = staffNewPwLogin.json() as { token: string };

    // 2. Patient onboarding registration + self-edit + password change + IDOR protection
    const regRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-18@example.invalid',
        password: 'OmarInitial2026!',
        name: 'Omar Al-Zahrani',
        phone: '+00000000003',
        gender: 'male',
        bloodType: 'O+',
        city: 'Jeddah',
        diabetesType: 'type_2',
        allergies: ['Penicillin'],
        age: 42,
        weight: 84,
        height: 176,
        conditions: ['diabetes'],
        pairCode: 'KFSH-2026',
      },
    });
    assert.equal(regRes.status, 201);
    const regBody = regRes.json() as {
      profile: {
        id: string;
        mrn: string;
        gender: string;
        bloodType: string;
        city: string;
        diabetesType: string;
        allergies: string[];
      };
      token: string;
    };
    assert.equal(regBody.profile.gender, 'male');
    assert.equal(regBody.profile.bloodType, 'O+');
    assert.equal(regBody.profile.city, 'Jeddah');
    assert.equal(regBody.profile.diabetesType, 'type_2');
    assert.deepEqual(regBody.profile.allergies, ['Penicillin']);

    // Patient cannot access staff endpoints -> 403
    const patientOnStaffMe = await injectRequest(app, {
      method: 'GET',
      url: '/api/auth/staff/me',
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    assert.equal(patientOnStaffMe.status, 403);

    // Cross-patient IDOR edit blocked -> 403
    const crossPatientPatch = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/auth/profile/p-101',
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: { weight: 99 },
    });
    assert.equal(crossPatientPatch.status, 403);

    // Staff cannot call patient self-edit endpoint -> 403
    const staffOnSelfPatch = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/auth/profile/${regBody.profile.id}`,
      headers: { Authorization: `Bearer ${freshStaffToken}` },
      body: { weight: 99 },
    });
    assert.equal(staffOnSelfPatch.status, 403);

    // Patient self-edit updates demographics/health fields, clears whatsapp & diabetesType, preserves immutable fields & passwordHash
    const selfPatchRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/auth/profile/${regBody.profile.id}`,
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: {
        id: 'evil-id',
        role: 'hospital_admin',
        email: 'test-user-19@example.invalid',
        mrn: 'MRN-FAKE',
        age: 43,
        weight: 79.5,
        height: 177,
        city: 'Riyadh',
        bloodType: 'A+',
        whatsapp: '',
        diabetesType: null,
        allergies: ['Penicillin', 'Shellfish'],
      },
    });
    assert.equal(selfPatchRes.status, 200);
    const selfPatched = (
      selfPatchRes.json() as {
        profile: {
          id: string;
          role: string;
          email: string;
          mrn: string;
          age: number;
          weight: number;
          height: number;
          city: string;
          bloodType: string;
          phone?: string;
          whatsapp?: string;
          diabetesType?: string;
          allergies: string[];
        };
      }
    ).profile;
    assert.equal(selfPatched.id, regBody.profile.id);
    assert.equal(selfPatched.role, 'patient');
    assert.equal(selfPatched.email, 'test-user-18@example.invalid');
    assert.equal(selfPatched.mrn, regBody.profile.mrn);
    assert.equal(selfPatched.age, 43);
    assert.equal(selfPatched.weight, 79.5);
    assert.equal(selfPatched.height, 177);
    assert.equal(selfPatched.city, 'Riyadh');
    assert.equal(selfPatched.bloodType, 'A+');
    assert.equal(selfPatched.phone, '+00000000003');
    assert.equal(selfPatched.whatsapp, undefined);
    assert.equal(selfPatched.diabetesType, undefined);
    assert.deepEqual(selfPatched.allergies, ['Penicillin', 'Shellfish']);

    // Verify password hash was preserved after profile edit
    const loginAfterEdit = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/login',
      body: { email: 'test-user-18@example.invalid', password: 'OmarInitial2026!' },
    });
    assert.equal(loginAfterEdit.status, 200);

    // Patient password change: wrong current -> 401
    const patientBadPw = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/change-password',
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: { currentPassword: 'WrongPassword!', newPassword: 'OmarNewPass2026!' },
    });
    assert.equal(patientBadPw.status, 401);

    // Patient password change succeeds and login with new password works + profile fields intact
    const patientGoodPw = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/change-password',
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: { currentPassword: 'OmarInitial2026!', newPassword: 'OmarNewPass2026!' },
    });
    assert.equal(patientGoodPw.status, 200);
    assert.deepEqual(patientGoodPw.json(), { updated: true });

    const patientNewLogin = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/login',
      body: { email: 'test-user-18@example.invalid', password: 'OmarNewPass2026!' },
    });
    assert.equal(patientNewLogin.status, 200);
    assert.equal(
      (patientNewLogin.json() as { profile: { city: string; weight: number } }).profile.city,
      'Riyadh'
    );
    assert.equal(
      (patientNewLogin.json() as { profile: { city: string; weight: number } }).profile.weight,
      79.5
    );

    // 3. Hospital clinician editing linked patient profile + ramadanMode + cross-hospital/unlinked checks
    const unlinkedPatientReg = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-20@example.invalid',
        password: 'UnlinkedPass2026!',
        name: 'Unlinked Patient',
        age: 50,
        weight: 70,
        height: 170,
      },
    });
    assert.equal(unlinkedPatientReg.status, 201);
    const unlinkedId = (unlinkedPatientReg.json() as { profile: { id: string } }).profile.id;

    // Unlinked patient rejected (403)
    const editUnlinkedRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/hospitals/h1/patients/${unlinkedId}`,
      headers: { Authorization: `Bearer ${freshStaffToken}` },
      body: { weight: 65 },
    });
    assert.equal(editUnlinkedRes.status, 403);

    // Cross-hospital staff rejected (403)
    const h2Token = signAuthToken({
      sub: 'staff-h2',
      role: 'physician',
      hospitalId: 'h2',
      email: 'test-user-10@example.invalid',
    });
    const editCrossHospitalRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/hospitals/h1/patients/${regBody.profile.id}`,
      headers: { Authorization: `Bearer ${h2Token}` },
      body: { weight: 78 },
    });
    assert.equal(editCrossHospitalRes.status, 403);

    // Seed custom Ramadan times for Omar first to ensure clinician ramadanMode toggle preserves them
    getStore().saveRamadanSettings({
      userId: regBody.profile.id,
      enabled: false,
      suhoorTime: '04:12',
      iftarTime: '18:52',
      hydrationReminderEnabled: false,
      medicationRemindersAdjusted: true,
    });

    const clinicEditRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/hospitals/h1/patients/${regBody.profile.id}`,
      headers: { Authorization: `Bearer ${freshStaffToken}` },
      body: {
        name: 'Omar Al-Zahrani (Updated)',
        weight: 77,
        city: 'Dammam',
        insuranceProvider: 'Bupa Arabia',
        conditions: ['diabetes', 'hypertension'],
        ramadanMode: true,
        email: 'test-user-21@example.invalid',
      },
    });
    assert.equal(clinicEditRes.status, 200);
    const clinicEditBody = clinicEditRes.json() as {
      patient: { userId: string; name: string; weight: number; ramadanMode: boolean };
      profile: { email: string; city: string; insuranceProvider: string; conditions: string[] };
    };
    assert.equal(clinicEditBody.patient.name, 'Omar Al-Zahrani (Updated)');
    assert.equal(clinicEditBody.patient.weight, 77);
    assert.equal(clinicEditBody.patient.ramadanMode, true);
    assert.equal(clinicEditBody.profile.email, 'test-user-18@example.invalid');
    assert.equal(clinicEditBody.profile.city, 'Dammam');
    assert.equal(clinicEditBody.profile.insuranceProvider, 'Bupa Arabia');
    assert.deepEqual(clinicEditBody.profile.conditions, ['diabetes', 'hypertension']);

    const savedRamadan = getStore().getRamadanSettings(regBody.profile.id);
    assert.equal(savedRamadan?.enabled, true);
    assert.equal(savedRamadan?.suhoorTime, '04:12');
    assert.equal(savedRamadan?.iftarTime, '18:52');
    assert.equal(savedRamadan?.hydrationReminderEnabled, false);

    // Verify patient password still intact after hospital edit
    const patientLoginAfterHospitalEdit = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/login',
      body: { email: 'test-user-18@example.invalid', password: 'OmarNewPass2026!' },
    });
    assert.equal(patientLoginAfterHospitalEdit.status, 200);

    // 4. Flexible / custom food logging via analyze-meal & SQLite persistence
    let forwardedAiBody: Record<string, unknown> | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      forwardedAiBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          total_calories: 280,
          total_carbs: 34,
          total_sodium: 95,
          total_sugar: 22,
          total_saturated_fat: 3,
          ai_impact_note: 'Light pre-workout energy boost; monitor post-snack glucose.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const customMealRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${regBody.profile.id}/analyze-meal`,
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: {
        mealType: 'snack',
        customMealLabel: 'Pre-Workout Dates & Laban',
        description: '3 Medjool dates with 1 cup low-fat laban',
      },
    });
    assert.equal(customMealRes.status, 201);
    const customMealBody = customMealRes.json() as {
      log: { mealType: string; customMealLabel?: string; totalCalories: number };
      liveAi: boolean;
    };
    assert.equal(customMealBody.liveAi, true);
    assert.equal(customMealBody.log.mealType, 'snack');
    assert.equal(customMealBody.log.customMealLabel, 'Pre-Workout Dates & Laban');
    assert.equal(
      (forwardedAiBody as Record<string, unknown> | null)?.description,
      'Pre-Workout Dates & Laban: 3 Medjool dates with 1 cup low-fat laban'
    );

    // Also test customMealLabel with omitted mealType (defaults to 'snack') & AI fallback
    globalThis.fetch = (async () => {
      throw new Error('AI offline');
    }) as typeof fetch;

    const labelOnlyMealRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${regBody.profile.id}/analyze-meal`,
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: {
        customMealLabel: 'Late Night Chamomile & Almonds',
      },
    });
    assert.equal(labelOnlyMealRes.status, 201);
    const labelOnlyBody = labelOnlyMealRes.json() as {
      log: {
        mealType: string;
        customMealLabel?: string;
        items: { name: string }[];
      };
      liveAi: boolean;
    };
    assert.equal(labelOnlyBody.liveAi, false);
    assert.equal(labelOnlyBody.log.mealType, 'snack');
    assert.equal(labelOnlyBody.log.customMealLabel, 'Late Night Chamomile & Almonds');
    assert.equal(labelOnlyBody.log.items[0].name, 'Late Night Chamomile & Almonds');

    const directFoodRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/health-data/${regBody.profile.id}/food`,
      headers: { Authorization: `Bearer ${regBody.token}` },
      body: {
        customMealLabel: 'Mid-Morning Greek Yogurt',
        totalCalories: 180,
        totalCarbs: 14,
        totalSodium: 75,
        totalSugar: 6,
        totalSaturatedFat: 2,
      },
    });
    assert.equal(directFoodRes.status, 201);
    assert.equal(
      (directFoodRes.json() as { log: { customMealLabel?: string; mealType: string } }).log
        .customMealLabel,
      'Mid-Morning Greek Yogurt'
    );
    assert.equal(
      (directFoodRes.json() as { log: { customMealLabel?: string; mealType: string } }).log
        .mealType,
      'snack'
    );

    const storedLogs = getStore().listFoodLogs(regBody.profile.id);
    assert.equal(storedLogs.length, 3);
    assert.equal(storedLogs[0].customMealLabel, 'Pre-Workout Dates & Laban');
    assert.equal(storedLogs[1].customMealLabel, 'Late Night Chamomile & Almonds');
    assert.equal(storedLogs[2].customMealLabel, 'Mid-Morning Greek Yogurt');
  } finally {
    globalThis.fetch = origFetch;
    httpServer.close();
  }
});

test('SQLite migration, non-destructive demo backfill, movement stats, sleep routine preset, and bilingual fields persist across reloads', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-upgrade-persist-'));
  const dbFile = path.join(tempDir, 'upgrade.db');

  try {
    // 1. Seed initial DB and verify bilingual + movement fields on seeded patients
    const s1 = new SqliteStore(dbFile);
    seedDemoHospitalDataIfEmpty(s1);
    const p101Preds = s1.listPredictions('p-101');
    const p101LatestPred = p101Preds[p101Preds.length - 1];
    assert.ok(p101LatestPred.geminiNarrativeAr);
    assert.ok((p101LatestPred.recommendedActionsAr?.length ?? 0) >= 2);

    const p101Ramadan = s1.getRamadanSettings('p-101');
    assert.ok(p101Ramadan?.fastingRecommendation?.reasoningAr);
    assert.ok((p101Ramadan?.fastingRecommendation?.precautionsAr?.length ?? 0) >= 2);

    const p101Readings = s1.listReadings('p-101');
    const p101LatestReading = p101Readings[p101Readings.length - 1];
    assert.ok((p101LatestReading.activeCaloriesKcal ?? 0) > 0);
    assert.ok((p101LatestReading.totalCaloriesKcal ?? 0) > 1500);
    assert.ok((p101LatestReading.distanceKm ?? 0) > 0);
    assert.ok((p101LatestReading.exerciseSessions?.length ?? 0) >= 1);

    // 2. Simulate an older seeded row missing EN/AR/movement fields and verify non-destructive backfill
    s1.addPrediction({
      ...p101LatestPred,
      geminiNarrativeAr: undefined,
      recommendedActionsAr: undefined,
    });
    s1.addReading({
      ...p101LatestReading,
      activeCaloriesKcal: undefined,
      totalCaloriesKcal: undefined,
      distanceKm: undefined,
      exerciseSessions: undefined,
    });
    // Also set a custom user-modified narrative on p-102 to verify backfill never overwrites existing values
    const p102Preds = s1.listPredictions('p-102');
    const p102Latest = p102Preds[p102Preds.length - 1];
    s1.addPrediction({
      ...p102Latest,
      geminiNarrativeAr: 'ملاحظة طبيب مخصصة محفوظة',
    });

    seedDemoHospitalDataIfEmpty(s1);
    s1.close();

    // 3. Reopen SQLite from disk and verify persistence + non-destructive backfill
    const s2 = new SqliteStore(dbFile);
    const reloadedP101Pred = s2.listPredictions('p-101').at(-1)!;
    assert.ok(reloadedP101Pred.geminiNarrativeAr);
    assert.ok((reloadedP101Pred.recommendedActionsAr?.length ?? 0) >= 2);

    const reloadedP101Reading = s2.listReadings('p-101').at(-1)!;
    assert.ok((reloadedP101Reading.activeCaloriesKcal ?? 0) > 0);
    assert.ok((reloadedP101Reading.distanceKm ?? 0) > 0);
    assert.ok((reloadedP101Reading.exerciseSessions?.length ?? 0) >= 1);

    const reloadedP102Pred = s2.listPredictions('p-102').at(-1)!;
    assert.equal(reloadedP102Pred.geminiNarrativeAr, 'ملاحظة طبيب مخصصة محفوظة');

    // Verify CheckInConfig sleepRoutinePreset & targetSleepHours + FoodLog aiImpactNoteAr persist
    s2.saveCheckInConfig({
      userId: 'p-101',
      enabled: true,
      intervalHours: 4,
      gracePeriodMinutes: 15,
      sleepAware: true,
      sleepStart: '09:00',
      sleepEnd: '17:00',
      sleepRoutinePreset: 'shift_worker',
      targetSleepHours: 8,
      timezone: 'Asia/Riyadh',
      timezoneOffsetMinutes: 180,
      wakeUpCheckInEnabled: true,
      notifyFamilyOnMiss: true,
      notifyHospitalOnMiss: true,
      whatsappAlertEnabled: true,
    });
    s2.addFoodLog({
      id: 'f-ar-persist',
      userId: 'p-101',
      timestamp: '2026-12-02T12:00:00.000Z',
      mealType: 'lunch',
      items: [],
      totalCalories: 400,
      totalCarbs: 40,
      totalSodium: 300,
      totalSugar: 5,
      totalSaturatedFat: 4,
      source: 'manual',
      aiImpactNote: 'Balanced meal',
      aiImpactNoteAr: 'وجبة متوازنة',
    });
    s2.close();

    const s3 = new SqliteStore(dbFile);
    const cfg3 = s3.getCheckInConfig('p-101');
    assert.equal(cfg3?.sleepRoutinePreset, 'shift_worker');
    assert.equal(cfg3?.targetSleepHours, 8);
    assert.equal(cfg3?.sleepStart, '09:00');
    assert.equal(cfg3?.sleepEnd, '17:00');
    const food3 = s3.listFoodLogs('p-101').find((f) => f.id === 'f-ar-persist');
    assert.equal(food3?.aiImpactNoteAr, 'وجبة متوازنة');
    s3.close();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Arabic clinical reports, Hospital Clinician AI Chat (global & patient), daytime shift sleep routine, Health Connect movement, and bilingual AI proxy', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  const origFetch = globalThis.fetch;

  try {
    const staffLoginRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: {
        email: 'physician1@example.invalid',
        password: 'DhtHospital2026!',
      },
    });
    assert.equal(staffLoginRes.status, 200);
    const { token: staffToken } = staffLoginRes.json() as { token: string };

    const patientLoginRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/login',
      body: {
        email: 'patient1@example.invalid',
        password: 'Patient2026!',
      },
    });
    assert.equal(patientLoginRes.status, 200);
    const { token: p101Token } = patientLoginRes.json() as { token: string };

    // ─── 1. Arabic Clinical Report Fallback (zero English fallback leaks) ──────
    globalThis.fetch = (async () => {
      throw new Error('AI service offline');
    }) as typeof fetch;

    const arReportRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/report',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { scope: 'full', locale: 'ar' },
    });
    assert.equal(arReportRes.status, 200);
    const arReportBody = arReportRes.json() as {
      liveAi: boolean;
      report: {
        locale?: string;
        patientName: string;
        hospitalName: string;
        summaryTitle: string;
        executiveSummary: string;
        vitalsSnapshot: { bp?: string; sleepHours?: string };
        keyTrends: string[];
        sleepAnalysis: string;
        nutritionAnalysis: string;
        ramadanAssessment: string;
        recommendations: string[];
        physicianNotesSummary: string;
        sourceModel: string;
      };
    };
    assert.equal(arReportBody.liveAi, false);
    const rep = arReportBody.report;
    assert.equal(rep.locale, 'ar');
    assert.equal(rep.patientName, 'أحمد المنصور');
    assert.equal(rep.hospitalName, 'مستشفى DHT');
    assert.ok(rep.summaryTitle.includes('تقرير التوأم الصحي السريري'));
    assert.ok(!rep.summaryTitle.includes('Clinical Health Twin Report'));
    assert.ok(rep.vitalsSnapshot.bp?.includes('ملم زئبق'));
    assert.ok(rep.vitalsSnapshot.sleepHours?.includes('ساعة'));
    assert.ok(!rep.sleepAnalysis.includes('Latest sleep session recorded'));
    assert.ok(!rep.nutritionAnalysis.includes('No dietary logs submitted'));
    assert.ok(!rep.ramadanAssessment.includes('Stage 2 hypertension'));
    assert.ok(!rep.sourceModel.includes('DHT Clinical Engine'));
    assert.ok(rep.recommendations.every((r) => /[\u0600-\u06FF]/.test(r)));
    assert.ok(rep.keyTrends.every((t) => /[\u0600-\u06FF]/.test(t)));

    // Also test a minimal patient with zero sleep/food/notes/ramadan in Arabic report
    const emptyPatientReg = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-22@example.invalid',
        password: 'EmptyPatient2026!',
        name: 'Sami Al-Harbi',
        nameAr: 'سامي الحربي',
        age: 51,
        weight: 80,
        height: 175,
        conditions: ['hypertension'],
        language: 'ar',
        pairCode: 'KFSH-2026',
      },
    });
    assert.equal(emptyPatientReg.status, 201);
    const { profile: emptyProfile, token: emptyPatientToken } = emptyPatientReg.json() as {
      profile: { id: string };
      token: string;
    };

    const emptyArReportRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${emptyProfile.id}/report`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { locale: 'ar' },
    });
    assert.equal(emptyArReportRes.status, 200);
    const emptyRep = (emptyArReportRes.json() as { report: typeof rep }).report;
    assert.equal(emptyRep.locale, 'ar');
    assert.ok(!emptyRep.sleepAnalysis.includes('No sleep sessions synced yet'));
    assert.ok(!emptyRep.nutritionAnalysis.includes('No dietary logs submitted'));
    assert.ok(!emptyRep.ramadanAssessment.includes('Ramadan'));
    assert.ok(!emptyRep.physicianNotesSummary.includes('No prior physician chart notes logged'));
    assert.ok(!emptyRep.recommendations.join(' ').includes('Maintain scheduled vitals'));

    // Verify /insights/weekly-report forwards movement fields when online
    let capturedReportPayload: Record<string, unknown> | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      capturedReportPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          summary_title: 'تقرير سريري متكامل',
          clinical_narrative: 'متابعة مستقرة لحالة المريض.',
          key_trends: ['ضغط الدم تحت المراقبة'],
          sleep_summary: 'نوم مستقر.',
          nutrition_summary: 'تغذية متوازنة.',
          ramadan_summary: 'تحت المتابعة الرمضانية.',
          recommended_actions: ['الاستمرار على الخطة العلاجية'],
          source_model: 'gemini-2.5-flash',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const liveReportRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/report',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { locale: 'ar' },
    });
    assert.equal(liveReportRes.status, 200);
    assert.equal((liveReportRes.json() as { liveAi: boolean }).liveAi, true);
    const sentReadings = (capturedReportPayload as { readings: Record<string, unknown>[] } | null)
      ?.readings;
    assert.ok(sentReadings && sentReadings.length > 0);
    assert.ok(sentReadings[sentReadings.length - 1].active_calories_kcal !== undefined);
    assert.ok(sentReadings[sentReadings.length - 1].total_calories_kcal !== undefined);
    assert.ok(sentReadings[sentReadings.length - 1].distance_km !== undefined);

    // ─── 2. Hospital Clinician AI Chat (Global + Patient, EN & AR, RBAC) ──────
    globalThis.fetch = (async () => {
      throw new Error('AI service offline');
    }) as typeof fetch;

    // RBAC guards: patient blocked (403), cross-hospital staff blocked (403), unlinked patient blocked (403)
    const patientGlobalBlocked = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/chat',
      headers: { Authorization: `Bearer ${p101Token}` },
      body: { message: 'Show high risk patients' },
    });
    assert.equal(patientGlobalBlocked.status, 403);

    const patientSpecificBlocked = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/ai/chat',
      headers: { Authorization: `Bearer ${p101Token}` },
      body: { message: 'Summarize vitals' },
    });
    assert.equal(patientSpecificBlocked.status, 403);

    const h2Token = signAuthToken({
      sub: 'staff-h2',
      role: 'physician',
      hospitalId: 'h2',
      email: 'test-user-10@example.invalid',
    });
    const crossHospGlobal = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/chat',
      headers: { Authorization: `Bearer ${h2Token}` },
      body: { message: 'Show high risk patients' },
    });
    assert.equal(crossHospGlobal.status, 403);

    const crossHospPatient = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/ai/chat',
      headers: { Authorization: `Bearer ${h2Token}` },
      body: { message: 'Summarize vitals' },
    });
    assert.equal(crossHospPatient.status, 403);

    // Also verify hospitalSharing=false rejects patient-specific AI chat (403)
    const p103Features = getStore().getOrInitFeatures('p-103');
    getStore().saveFeatureToggles({ ...p103Features, hospitalSharing: false });
    const unsharedPatientChat = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-103/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Summarize vitals' },
    });
    assert.equal(unsharedPatientChat.status, 403);
    getStore().saveFeatureToggles({ ...p103Features, hospitalSharing: true });

    // Global cohort offline EN + AR
    const globalEnRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Which patients are critical today?', locale: 'en' },
    });
    assert.equal(globalEnRes.status, 200);
    const globalEn = globalEnRes.json() as {
      mode: string;
      liveAi: boolean;
      reply: string;
      content: string;
      referencedPatients: { userId: string }[];
      suggestedFollowUps: string[];
    };
    assert.equal(globalEn.mode, 'global');
    assert.equal(globalEn.liveAi, false);
    assert.equal(globalEn.reply, globalEn.content);
    assert.ok(globalEn.reply.includes('Salma Al-Qahtani') || globalEn.reply.includes('Ahmed Al-Mansoor'));
    assert.ok(globalEn.referencedPatients.length >= 2);
    assert.ok(globalEn.suggestedFollowUps.length >= 1);

    const globalArRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'من هم المرضى ذوو الخطورة المرتفعة؟', locale: 'ar' },
    });
    assert.equal(globalArRes.status, 200);
    const globalAr = globalArRes.json() as typeof globalEn;
    assert.equal(globalAr.mode, 'global');
    assert.equal(globalAr.liveAi, false);
    assert.ok(/[\u0600-\u06FF]/.test(globalAr.reply));
    assert.ok(globalAr.reply.includes('سلمى القحطاني') || globalAr.reply.includes('أحمد المنصور'));

    // Patient-specific offline EN + AR
    const patEnRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Summarize Ahmed BP and sleep', locale: 'en' },
    });
    assert.equal(patEnRes.status, 200);
    const patEn = patEnRes.json() as typeof globalEn & { patientId: string };
    assert.equal(patEn.mode, 'patient');
    assert.equal(patEn.patientId, 'p-101');
    assert.equal(patEn.liveAi, false);
    assert.ok(patEn.reply.includes('164/98'));

    const patArRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'لخص وضع ضغط الدم والنوم للمريض', locale: 'ar' },
    });
    assert.equal(patArRes.status, 200);
    const patAr = patArRes.json() as typeof patEn;
    assert.equal(patAr.mode, 'patient');
    assert.equal(patAr.patientId, 'p-101');
    assert.ok(patAr.reply.includes('أحمد المنصور'));

    // Online AI service forwarding for patient chat
    let capturedChatPayload: Record<string, unknown> | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      capturedChatPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          reply: 'Ahmed shows sustained hypertension; review Furosemide timing.',
          live_ai: true,
          model_used: 'gemini-2.5-flash',
          suggested_follow_ups: ['Check morning weight trend'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const patLiveRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/ai/chat',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: {
        message: 'Evaluate diuretic safety',
        history: [{ role: 'user', content: 'Previous BP check' }],
        locale: 'en',
      },
    });
    assert.equal(patLiveRes.status, 200);
    const patLive = patLiveRes.json() as typeof patEn & { modelUsed: string };
    assert.equal(patLive.liveAi, true);
    assert.equal(patLive.modelUsed, 'gemini-2.5-flash');
    assert.equal((capturedChatPayload as { mode: string } | null)?.mode, 'patient');
    assert.ok(
      ((capturedChatPayload as { patient?: { readings?: unknown[] } } | null)?.patient?.readings
        ?.length ?? 0) >= 7
    );

    // ─── 3. Custom Sleep Routine (Daytime Shift Worker 09:00-17:00) ──────────
    const shiftCfgRes = await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${emptyProfile.id}/checkin/config`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
      body: {
        sleepAware: true,
        sleepStart: '09:00',
        sleepEnd: '17:00',
        sleepRoutinePreset: 'shift_worker',
        targetSleepHours: 8,
        timezoneOffsetMinutes: 180,
      },
    });
    assert.equal(shiftCfgRes.status, 200);
    const shiftCfgBody = shiftCfgRes.json() as {
      config: {
        sleepStart: string;
        sleepEnd: string;
        sleepRoutinePreset: string;
        targetSleepHours: number;
        timezoneOffsetMinutes: number;
        sleepAware: boolean;
        enabled: boolean;
        intervalHours: 2 | 4 | 8 | 12;
        gracePeriodMinutes: number;
        wakeUpCheckInEnabled: boolean;
        notifyFamilyOnMiss: boolean;
        notifyHospitalOnMiss: boolean;
        whatsappAlertEnabled: boolean;
        userId: string;
      };
    };
    assert.equal(shiftCfgBody.config.sleepRoutinePreset, 'shift_worker');
    assert.equal(shiftCfgBody.config.targetSleepHours, 8);
    assert.equal(shiftCfgBody.config.sleepStart, '09:00');
    assert.equal(shiftCfgBody.config.sleepEnd, '17:00');

    // Verify daytime window pauses at 11:30 Riyadh (08:30Z) and wakes at 22:00 Riyadh (19:00Z)
    const riyadhDaySleepUtc = new Date('2026-12-02T08:30:00.000Z');
    const riyadhNightAwakeUtc = new Date('2026-12-02T19:00:00.000Z');
    assert.equal(isUserInSleepWindow(shiftCfgBody.config, riyadhDaySleepUtc), true);
    assert.equal(isUserInSleepWindow(shiftCfgBody.config, riyadhNightAwakeUtc), false);

    const pausedDayShiftEv = scheduleCheckIn(emptyProfile.id, 'scheduled', riyadhDaySleepUtc);
    assert.equal(pausedDayShiftEv.pausedForSleep, true);
    const awakeNightShiftEv = scheduleCheckIn(emptyProfile.id, 'scheduled', riyadhNightAwakeUtc);
    assert.equal(awakeNightShiftEv.pausedForSleep, false);

    // Verify overnight custom window (23:30 - 07:30)
    assert.equal(
      isUserInSleepWindow(
        { ...shiftCfgBody.config, sleepStart: '23:30', sleepEnd: '07:30', sleepRoutinePreset: 'night_owl' },
        new Date('2026-12-02T20:45:00.000Z') // 23:45 Riyadh
      ),
      true
    );

    // ─── 4. Rich Health Connect Movement Stats Sync + Persistence + Timeline ───
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          user_id: emptyProfile.id,
          predicted_for: '2026-12-02',
          phase: 'baseline_gemini',
          training_days_count: 1,
          overall_risk_score: 0.22,
          health_score: 78,
          risk_level: 'low',
          metric_scores: { movement: 90 },
          anomalies: [],
          anomalies_ar: [],
          gemini_narrative: 'Active movement and stable blood pressure.',
          gemini_narrative_ar: 'نشاط بدني ممتاز وضغط دم مستقر.',
          recommended_actions: ['Keep daily 8k steps'],
          recommended_actions_ar: ['الاستمرار على 8000 خطوة يومياً'],
          should_notify_hospital: false,
          should_trigger_checkin: false,
          should_notify_family: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const hcMovementRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/health-data/${emptyProfile.id}/sync-health-connect`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
      body: {
        readings: [
          {
            timestamp: '2026-12-02T14:00:00.000Z',
            bpSystolic: 120,
            bpDiastolic: 78,
            restingBpm: 66,
            steps: 8650,
            activeMinutes: 52,
            activeCaloriesKcal: 435,
            totalCaloriesKcal: 2180,
            distanceKm: 6.45,
            exerciseSessions: [
              {
                type: 'running',
                title: 'Evening Corniche Run',
                startTime: '2026-12-02T13:00:00.000Z',
                durationMinutes: 34,
                caloriesBurned: 310,
                distanceKm: 4.8,
                steps: 5100,
                avgBpm: 138,
              },
            ],
          },
        ],
      },
    });
    assert.equal(hcMovementRes.status, 200);
    const hcBody = hcMovementRes.json() as {
      synced: { readings: number };
      prediction: { recommendedActionsAr?: string[] };
    };
    assert.equal(hcBody.synced.readings, 1);
    assert.deepEqual(hcBody.prediction.recommendedActionsAr, ['الاستمرار على 8000 خطوة يومياً']);

    const overviewRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/health-data/${emptyProfile.id}/overview`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
    });
    assert.equal(overviewRes.status, 200);
    const overviewReadings = (
      overviewRes.json() as {
        readings: {
          activeCaloriesKcal?: number;
          totalCaloriesKcal?: number;
          distanceKm?: number;
          exerciseSessions?: { title: string; type: string; durationMinutes: number }[];
        }[];
      }
    ).readings;
    assert.equal(overviewReadings[0].activeCaloriesKcal, 435);
    assert.equal(overviewReadings[0].totalCaloriesKcal, 2180);
    assert.equal(overviewReadings[0].distanceKm, 6.45);
    assert.equal(overviewReadings[0].exerciseSessions?.[0].title, 'Evening Corniche Run');

    const hospPatSummaryRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/hospitals/h1/patients/${emptyProfile.id}`,
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(hospPatSummaryRes.status, 200);
    const hospSummary = hospPatSummaryRes.json() as {
      patient: {
        timeline: { activeCaloriesKcal?: number; distanceKm?: number }[];
        lastPrediction?: { recommendedActionsAr?: string[] };
      };
    };
    assert.equal(hospSummary.patient.timeline[0].activeCaloriesKcal, 435);
    assert.equal(hospSummary.patient.timeline[0].distanceKm, 6.45);
    assert.deepEqual(hospSummary.patient.lastPrediction?.recommendedActionsAr, [
      'الاستمرار على 8000 خطوة يومياً',
    ]);

    // ─── 5. Bilingual Ramadan & Meal Analysis & Chat liveAi ──────────────────
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          recommended: true,
          risk_level: 'moderate',
          reasoning: 'Controlled BP supports fasting.',
          reasoning_ar: 'استقرار الضغط يدعم الصيام الآمن.',
          precautions: ['Monitor evening BP.'],
          precautions_ar: ['مراقبة ضغط الدم مساءً.'],
          conditions: ['hypertension'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const ramadanPutRes = await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${emptyProfile.id}/ramadan`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
      body: { enabled: true },
    });
    assert.equal(ramadanPutRes.status, 200);
    const ramadanPutBody = ramadanPutRes.json() as {
      ramadan: {
        fastingRecommendation?: {
          reasoningAr?: string;
          precautionsAr?: string[];
        };
      };
    };
    assert.equal(
      ramadanPutBody.ramadan.fastingRecommendation?.reasoningAr,
      'استقرار الضغط يدعم الصيام الآمن.'
    );
    assert.deepEqual(ramadanPutBody.ramadan.fastingRecommendation?.precautionsAr, [
      'مراقبة ضغط الدم مساءً.',
    ]);

    // Meal analyze Arabic offline fallback
    globalThis.fetch = (async () => {
      throw new Error('AI offline');
    }) as typeof fetch;

    const arMealRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${emptyProfile.id}/analyze-meal`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
      body: { description: 'شوربة عدس وسلطة خضراء', mealType: 'iftar', locale: 'ar' },
    });
    assert.equal(arMealRes.status, 201);
    const arMealBody = arMealRes.json() as {
      liveAi: boolean;
      log: { aiImpactNote?: string; aiImpactNoteAr?: string };
    };
    assert.equal(arMealBody.liveAi, false);
    assert.ok(/[\u0600-\u06FF]/.test(arMealBody.log.aiImpactNote || ''));
    assert.ok(/[\u0600-\u06FF]/.test(arMealBody.log.aiImpactNoteAr || ''));

    // Patient chat honors live_ai: false from Python
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ reply: 'إجابة محلية من الخدمة', live_ai: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const patChatHonestRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${emptyProfile.id}/chat`,
      headers: { Authorization: `Bearer ${emptyPatientToken}` },
      body: { message: 'كيف قراءاتي اليوم؟', locale: 'ar' },
    });
    assert.equal(patChatHonestRes.status, 200);
    assert.equal((patChatHonestRes.json() as { liveAi: boolean }).liveAi, false);
  } finally {
    globalThis.fetch = origFetch;
    httpServer.close();
  }
});

test('persistent SQLite AI chat sessions: patient companion continuity, reload persistence, DELETE, and hospital staff/patient isolation', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-chat-persist-'));
  const dbFile = path.join(tempDir, 'chat-persist.db');
  const origFetch = globalThis.fetch;

  try {
    resetMemoryOrSqliteDb(dbFile);
    seedDemoHospitalDataIfEmpty();

    const { app, httpServer } = createApiApp({ enableScheduler: false });
    try {
      // Login patient p-101, patient p-102, staff-1 (Dr. Nadia), and staff-2 (Dr. Tariq)
      const p101Login = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/login',
        body: { email: 'patient1@example.invalid', password: 'Patient2026!' },
      });
      assert.equal(p101Login.status, 200);
      const { token: p101Token } = p101Login.json() as { token: string };

      const p102Login = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/login',
        body: { email: 'patient2@example.invalid', password: 'Patient2026!' },
      });
      assert.equal(p102Login.status, 200);
      const { token: p102Token } = p102Login.json() as { token: string };

      const staff1Login = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/staff/login',
        body: { email: 'physician1@example.invalid', password: 'DhtHospital2026!' },
      });
      assert.equal(staff1Login.status, 200);
      const { token: staff1Token } = staff1Login.json() as { token: string };

      const staff2Login = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/staff/login',
        body: { email: 'physician2@example.invalid', password: 'DhtDoctor2026!' },
      });
      assert.equal(staff2Login.status, 200);
      const { token: staff2Token } = staff2Login.json() as { token: string };

      // ─── 1. Patient Companion Chat Continuity, Stateless Fallback, GET, Reload, DELETE ───
      const capturedPatientPayloads: Record<string, unknown>[] = [];
      let turnCounter = 0;
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        turnCounter++;
        capturedPatientPayloads.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            reply: `Patient reply #${turnCounter}`,
            live_ai: true,
            suggested_actions: [`Action ${turnCounter}A`, `Action ${turnCounter}B`],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      // Turn 1 with client history on empty DB (stateless compatibility forwards client history)
      const patPost1 = await injectRequest(app, {
        method: 'POST',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
        body: {
          message: 'My morning BP was 164/98',
          history: [{ role: 'user', content: 'Seeded context check' }],
        },
      });
      assert.equal(patPost1.status, 200);
      const patBody1 = patPost1.json() as {
        id: string;
        role: string;
        content: string;
        reply: string;
        liveAi: boolean;
        suggestedActions?: string[];
        sessionKey: string;
        createdAt: string;
      };
      assert.equal(patBody1.role, 'assistant');
      assert.equal(patBody1.content, 'Patient reply #1');
      assert.equal(patBody1.reply, 'Patient reply #1');
      assert.equal(patBody1.liveAi, true);
      assert.deepEqual(patBody1.suggestedActions, ['Action 1A', 'Action 1B']);
      assert.equal(patBody1.sessionKey, 'patient:p-101');
      assert.deepEqual(capturedPatientPayloads[0].history, [
        { role: 'user', content: 'Seeded context check' },
      ]);
      // Also verify activity_level forwarded on user & readings
      assert.equal(
        (capturedPatientPayloads[0].user as { activity_level?: string }).activity_level,
        'low'
      );

      // Turn 2 WITHOUT client history -> SQLite persisted turn 1 sent automatically!
      const patPost2 = await injectRequest(app, {
        method: 'POST',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
        body: { message: 'Should I pause fasting today?' },
      });
      assert.equal(patPost2.status, 200);
      assert.equal((patPost2.json() as { reply: string }).reply, 'Patient reply #2');
      assert.deepEqual(capturedPatientPayloads[1].history, [
        { role: 'user', content: 'My morning BP was 164/98' },
        { role: 'assistant', content: 'Patient reply #1' },
      ]);

      // GET returns ordered turns with liveAi & suggestedActions
      const patGet1 = await injectRequest(app, {
        method: 'GET',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
      });
      assert.equal(patGet1.status, 200);
      const patGetBody1 = patGet1.json() as {
        sessionKey: string;
        messages: {
          role: string;
          content: string;
          liveAi?: boolean;
          suggestedActions?: string[];
        }[];
      };
      assert.equal(patGetBody1.sessionKey, 'patient:p-101');
      assert.equal(patGetBody1.messages.length, 4);
      assert.deepEqual(
        patGetBody1.messages.map((m) => [m.role, m.content]),
        [
          ['user', 'My morning BP was 164/98'],
          ['assistant', 'Patient reply #1'],
          ['user', 'Should I pause fasting today?'],
          ['assistant', 'Patient reply #2'],
        ]
      );
      assert.equal(patGetBody1.messages[1].liveAi, true);
      assert.deepEqual(patGetBody1.messages[1].suggestedActions, ['Action 1A', 'Action 1B']);

      // Cross-patient & staff access to patient companion GET/DELETE blocked -> 403
      assert.equal(
        (
          await injectRequest(app, {
            method: 'GET',
            url: '/api/ai/p-101/chat',
            headers: { Authorization: `Bearer ${p102Token}` },
          })
        ).status,
        403
      );
      assert.equal(
        (
          await injectRequest(app, {
            method: 'DELETE',
            url: '/api/ai/p-101/chat',
            headers: { Authorization: `Bearer ${staff1Token}` },
          })
        ).status,
        403
      );

      // Verify same-millisecond monotonic seq ordering + full API persistence across SQLite reload
      getStore().appendChatMessages('patient:p-101', [
        { role: 'user', content: 'Same-ms user', createdAt: '2026-12-02T12:00:00.000Z' },
        {
          role: 'assistant',
          content: 'Same-ms assistant',
          liveAi: false,
          createdAt: '2026-12-02T12:00:00.000Z',
        },
      ]);
      getStore().close();

      // Reopen the same SQLite file without clearing tables and query via a fresh Express app
      setStore(new SqliteStore(dbFile));
      const { app: reloadedApp, httpServer: reloadedHttp } = createApiApp({
        enableScheduler: false,
      });
      try {
        const reloadedGet = await injectRequest(reloadedApp, {
          method: 'GET',
          url: '/api/ai/p-101/chat',
          headers: { Authorization: `Bearer ${p101Token}` },
        });
        assert.equal(reloadedGet.status, 200);
        const reloadedBody = reloadedGet.json() as {
          messages: { role: string; content: string; liveAi?: boolean }[];
        };
        assert.equal(reloadedBody.messages.length, 6);
        assert.deepEqual(
          reloadedBody.messages.map((m) => m.content),
          [
            'My morning BP was 164/98',
            'Patient reply #1',
            'Should I pause fasting today?',
            'Patient reply #2',
            'Same-ms user',
            'Same-ms assistant',
          ]
        );
        assert.equal(reloadedBody.messages[5].liveAi, false);
      } finally {
        reloadedHttp.close();
      }
    } finally {
      httpServer.close();
    }

    // Re-test clean SQLite disk reload without clearing tables!
    const diskDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-chat-disk-'));
    const diskFile = path.join(diskDir, 'disk.db');
    try {
      const s1 = new SqliteStore(diskFile);
      const sameTs = '2026-12-02T10:00:00.000Z';
      for (let i = 1; i <= 12; i++) {
        s1.appendChatMessages('patient:p-disk', [
          { role: 'user', content: `Q${i}`, createdAt: sameTs },
          { role: 'assistant', content: `A${i}`, liveAi: i % 2 === 0, createdAt: sameTs },
        ]);
      }
      const latest6 = s1.listChatMessages('patient:p-disk', 6);
      assert.deepEqual(
        latest6.map((m) => m.content),
        ['Q10', 'A10', 'Q11', 'A11', 'Q12', 'A12']
      );
      s1.close();

      const s2 = new SqliteStore(diskFile);
      const reloaded24 = s2.listChatMessages('patient:p-disk', 60);
      assert.equal(reloaded24.length, 24);
      assert.equal(reloaded24[0].content, 'Q1');
      assert.equal(reloaded24[23].content, 'A12');
      assert.equal(reloaded24[1].liveAi, false);
      assert.equal(reloaded24[3].liveAi, true);
      s2.close();
    } finally {
      fs.rmSync(diskDir, { recursive: true, force: true });
    }

    // Now test patient DELETE + full Hospital Global & Patient-Specific Chat Persistence & Isolation
    resetMemoryOrSqliteDb(':memory:');
    seedDemoHospitalDataIfEmpty();
    const { app: app2, httpServer: http2 } = createApiApp({ enableScheduler: false });
    try {
      const p101Login = await injectRequest(app2, {
        method: 'POST',
        url: '/api/auth/patient/login',
        body: { email: 'patient1@example.invalid', password: 'Patient2026!' },
      });
      const { token: p101Token } = p101Login.json() as { token: string };

      const staff1Login = await injectRequest(app2, {
        method: 'POST',
        url: '/api/auth/staff/login',
        body: { email: 'physician1@example.invalid', password: 'DhtHospital2026!' },
      });
      const { token: staff1Token } = staff1Login.json() as { token: string };

      const staff2Login = await injectRequest(app2, {
        method: 'POST',
        url: '/api/auth/staff/login',
        body: { email: 'physician2@example.invalid', password: 'DhtDoctor2026!' },
      });
      const { token: staff2Token } = staff2Login.json() as { token: string };

      const h2StaffToken = signAuthToken({
        sub: 'staff-h2',
        role: 'physician',
        hospitalId: 'h2',
        email: 'test-user-10@example.invalid',
      });

      let chatSeq = 0;
      const hospitalPayloads: Record<string, unknown>[] = [];
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        chatSeq++;
        hospitalPayloads.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            reply: `AI response #${chatSeq}`,
            live_ai: true,
            model_used: 'gemini-2.5-flash',
            suggested_follow_ups: [`FollowUp #${chatSeq}`],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      // Patient post then DELETE clears session
      await injectRequest(app2, {
        method: 'POST',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
        body: { message: 'Before clear' },
      });
      const delPat = await injectRequest(app2, {
        method: 'DELETE',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
      });
      assert.equal(delPat.status, 200);
      assert.deepEqual(delPat.json(), { cleared: true });

      const afterDelGet = await injectRequest(app2, {
        method: 'GET',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
      });
      assert.equal((afterDelGet.json() as { messages: unknown[] }).messages.length, 0);

      // Next POST after DELETE sees empty history again
      await injectRequest(app2, {
        method: 'POST',
        url: '/api/ai/p-101/chat',
        headers: { Authorization: `Bearer ${p101Token}` },
        body: { message: 'After clear' },
      });
      assert.deepEqual(hospitalPayloads[1].history, []);

      // Hospital Global AI Chat: Staff 1 multi-turn continuity
      const hospGlobal1 = await injectRequest(app2, {
        method: 'POST',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
        body: { message: 'Who is highest risk?', locale: 'en' },
      });
      assert.equal(hospGlobal1.status, 200);

      const hospGlobal2 = await injectRequest(app2, {
        method: 'POST',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
        body: { message: 'Compare their activity levels', locale: 'en' },
      });
      assert.equal(hospGlobal2.status, 200);
      const globalTurn2Payload = hospitalPayloads[3];
      assert.deepEqual(globalTurn2Payload.history, [
        { role: 'user', content: 'Who is highest risk?' },
        { role: 'assistant', content: 'AI response #3' },
      ]);
      // Cohort items carry activity_level
      assert.ok(
        (globalTurn2Payload.cohort as { activity_level?: string }[]).some(
          (c) => c.activity_level === 'low' || c.activity_level === 'high'
        )
      );

      // Staff 1 GET global history sees 2 messages; Staff 2 GET global history is empty (per-staff isolation!)
      const staff1GlobalHist = await injectRequest(app2, {
        method: 'GET',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      assert.equal(staff1GlobalHist.status, 200);
      const s1gBody = staff1GlobalHist.json() as {
        sessionKey: string;
        mode: string;
        messages: { role: string; content: string; modelUsed?: string; liveAi?: boolean }[];
      };
      assert.equal(s1gBody.sessionKey, 'hospital:h1:staff:staff-1:global');
      assert.equal(s1gBody.mode, 'global');
      assert.equal(s1gBody.messages.length, 4);
      assert.equal(s1gBody.messages[1].modelUsed, 'gemini-2.5-flash');
      assert.equal(s1gBody.messages[1].liveAi, true);

      const staff2GlobalHist = await injectRequest(app2, {
        method: 'GET',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff2Token}` },
      });
      assert.equal(staff2GlobalHist.status, 200);
      assert.equal(
        (staff2GlobalHist.json() as { sessionKey: string; messages: unknown[] }).sessionKey,
        'hospital:h1:staff:staff-2:global'
      );
      assert.equal((staff2GlobalHist.json() as { messages: unknown[] }).messages.length, 0);

      // Staff 2 DELETE does NOT clear Staff 1's global session
      await injectRequest(app2, {
        method: 'DELETE',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff2Token}` },
      });
      const staff1StillThere = await injectRequest(app2, {
        method: 'GET',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      assert.equal((staff1StillThere.json() as { messages: unknown[] }).messages.length, 4);

      // Staff 1 DELETE clears Staff 1's global session
      const delStaff1Global = await injectRequest(app2, {
        method: 'DELETE',
        url: '/api/hospitals/h1/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      assert.equal(delStaff1Global.status, 200);
      assert.deepEqual(delStaff1Global.json(), { cleared: true });
      assert.equal(
        (
          (
            await injectRequest(app2, {
              method: 'GET',
              url: '/api/hospitals/h1/ai/chat',
              headers: { Authorization: `Bearer ${staff1Token}` },
            })
          ).json() as { messages: unknown[] }
        ).messages.length,
        0
      );

      // Hospital Patient-Specific AI Chat continuity + GET/DELETE + RBAC isolation
      const patChat1 = await injectRequest(app2, {
        method: 'POST',
        url: '/api/hospitals/h1/patients/p-101/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
        body: { message: 'Review Ahmed medications', locale: 'en' },
      });
      assert.equal(patChat1.status, 200);

      const patChat2 = await injectRequest(app2, {
        method: 'POST',
        url: '/api/hospitals/h1/patients/p-101/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
        body: { message: 'Should he exercise today?', locale: 'en' },
      });
      assert.equal(patChat2.status, 200);
      const patTurn2Payload = hospitalPayloads[5];
      assert.deepEqual(patTurn2Payload.history, [
        { role: 'user', content: 'Review Ahmed medications' },
        { role: 'assistant', content: 'AI response #5' },
      ]);
      assert.equal(
        (patTurn2Payload.patient as { activity_level?: string }).activity_level,
        'low'
      );

      const staff1PatHist = await injectRequest(app2, {
        method: 'GET',
        url: '/api/hospitals/h1/patients/p-101/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      assert.equal(staff1PatHist.status, 200);
      const s1pBody = staff1PatHist.json() as {
        sessionKey: string;
        mode: string;
        patientId: string;
        messages: { role: string; content: string }[];
      };
      assert.equal(s1pBody.sessionKey, 'hospital:h1:staff:staff-1:patient:p-101');
      assert.equal(s1pBody.mode, 'patient');
      assert.equal(s1pBody.patientId, 'p-101');
      assert.equal(s1pBody.messages.length, 4);

      // Staff 2 & cross-hospital & patient blocked/isolated
      assert.equal(
        (
          (
            await injectRequest(app2, {
              method: 'GET',
              url: '/api/hospitals/h1/patients/p-101/ai/chat',
              headers: { Authorization: `Bearer ${staff2Token}` },
            })
          ).json() as { messages: unknown[] }
        ).messages.length,
        0
      );
      assert.equal(
        (
          await injectRequest(app2, {
            method: 'GET',
            url: '/api/hospitals/h1/ai/chat',
            headers: { Authorization: `Bearer ${h2StaffToken}` },
          })
        ).status,
        403
      );
      assert.equal(
        (
          await injectRequest(app2, {
            method: 'DELETE',
            url: '/api/hospitals/h1/patients/p-101/ai/chat',
            headers: { Authorization: `Bearer ${h2StaffToken}` },
          })
        ).status,
        403
      );
      assert.equal(
        (
          await injectRequest(app2, {
            method: 'GET',
            url: '/api/hospitals/h1/patients/p-101/ai/chat',
            headers: { Authorization: `Bearer ${p101Token}` },
          })
        ).status,
        403
      );

      // Patient revokes hospitalSharing -> GET/DELETE blocked 403
      const f101 = getStore().getOrInitFeatures('p-101');
      getStore().saveFeatureToggles({ ...f101, hospitalSharing: false });
      assert.equal(
        (
          await injectRequest(app2, {
            method: 'GET',
            url: '/api/hospitals/h1/patients/p-101/ai/chat',
            headers: { Authorization: `Bearer ${staff1Token}` },
          })
        ).status,
        403
      );
      getStore().saveFeatureToggles({ ...f101, hospitalSharing: true });

      const delStaff1Pat = await injectRequest(app2, {
        method: 'DELETE',
        url: '/api/hospitals/h1/patients/p-101/ai/chat',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });
      assert.equal(delStaff1Pat.status, 200);
      assert.deepEqual(delStaff1Pat.json(), { cleared: true });
    } finally {
      http2.close();
    }
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('activityLevel (low/moderate/high) across registration, profile PATCH, hospital PATCH, readings, custom ExerciseSession, SQLite migration/backfill, and AI forwarding', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app, httpServer } = createApiApp({ enableScheduler: false });
  const origFetch = globalThis.fetch;

  try {
    // Verify seeded patients p-101..p-106 have sensible activityLevel + non-destructive backfill
    assert.equal(getStore().getProfile('p-101')?.activityLevel, 'low');
    assert.equal(getStore().getProfile('p-102')?.activityLevel, 'moderate');
    assert.equal(getStore().getProfile('p-103')?.activityLevel, 'high');
    assert.equal(getStore().getProfile('p-104')?.activityLevel, 'low');
    assert.equal(getStore().getProfile('p-105')?.activityLevel, 'moderate');
    assert.equal(getStore().getProfile('p-106')?.activityLevel, 'high');

    // Simulate missing activityLevel on p-101 and custom activityLevel on p-102 before backfill
    const p101Existing = getStore().getProfile('p-101')!;
    getStore().saveProfile({ ...p101Existing, activityLevel: undefined });
    const p102Existing = getStore().getProfile('p-102')!;
    getStore().saveProfile({ ...p102Existing, activityLevel: 'high' });
    seedDemoHospitalDataIfEmpty();
    assert.equal(getStore().getProfile('p-101')?.activityLevel, 'low');
    assert.equal(getStore().getProfile('p-102')?.activityLevel, 'high');

    // Login staff
    const staffLoginRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: { email: 'physician1@example.invalid', password: 'DhtHospital2026!' },
    });
    const { token: staffToken } = staffLoginRes.json() as { token: string };

    // 1. Register patient with activityLevel: 'moderate'
    const regRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-23@example.invalid',
        password: 'ActivityPass2026!',
        name: 'Zaid Al-Dosari',
        age: 34,
        weight: 76,
        height: 178,
        activityLevel: 'moderate',
        conditions: ['diabetes'],
        pairCode: 'KFSH-2026',
      },
    });
    assert.equal(regRes.status, 201);
    const { profile, token: patientToken } = regRes.json() as {
      profile: { id: string; activityLevel?: string };
      token: string;
    };
    assert.equal(profile.activityLevel, 'moderate');

    // Reject invalid activityLevel -> 400
    const badPatch = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/auth/profile/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { activityLevel: 'extreme' },
    });
    assert.equal(badPatch.status, 400);

    // 2. Patient self-edit updates activityLevel to 'high', then clears with null
    const selfPatchHigh = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/auth/profile/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { activityLevel: 'high' },
    });
    assert.equal(selfPatchHigh.status, 200);
    assert.equal(
      (selfPatchHigh.json() as { profile: { activityLevel?: string } }).profile.activityLevel,
      'high'
    );

    const selfPatchNull = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/auth/profile/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { activityLevel: null },
    });
    assert.equal(selfPatchNull.status, 200);
    assert.equal(
      (selfPatchNull.json() as { profile: { activityLevel?: string } }).profile.activityLevel,
      undefined
    );

    // 3. Hospital clinician edit sets activityLevel to 'low'
    const hospPatchRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/hospitals/h1/patients/${profile.id}`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { activityLevel: 'low' },
    });
    assert.equal(hospPatchRes.status, 200);
    const hospPatchBody = hospPatchRes.json() as {
      patient: { activityLevel?: string };
      profile: { activityLevel?: string };
    };
    assert.equal(hospPatchBody.profile.activityLevel, 'low');
    assert.equal(hospPatchBody.patient.activityLevel, 'low');

    // 4. POST reading with activityLevel: 'high' and custom ExerciseSession (type: 'other', customLabel, intensity)
    let capturedPredictionPayload: Record<string, unknown> | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      capturedPredictionPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          user_id: profile.id,
          predicted_for: '2026-12-02',
          phase: 'baseline_gemini',
          training_days_count: 1,
          overall_risk_score: 0.19,
          health_score: 81,
          risk_level: 'low',
          metric_scores: { movement: 92 },
          anomalies: [],
          gemini_narrative: 'Strong activity and stable vitals.',
          recommended_actions: ['Stay hydrated'],
          should_notify_hospital: false,
          should_trigger_checkin: false,
          should_notify_family: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const readingRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/health-data/${profile.id}/readings`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        bpSystolic: 118,
        bpDiastolic: 76,
        restingBpm: 64,
        steps: 9100,
        activeMinutes: 55,
        activityLevel: 'high',
        exerciseSessions: [
          {
            type: 'other',
            customLabel: 'Padel Tennis',
            intensity: 'high',
            title: 'Evening Padel Match',
            startTime: '2026-12-02T17:00:00.000Z',
            durationMinutes: 50,
            caloriesBurned: 440,
          },
        ],
      },
    });
    assert.equal(readingRes.status, 201);
    const readingBody = readingRes.json() as {
      reading: {
        activityLevel?: string;
        exerciseSessions?: { type: string; customLabel?: string; intensity?: string }[];
      };
    };
    assert.equal(readingBody.reading.activityLevel, 'high');
    assert.equal(readingBody.reading.exerciseSessions?.[0].type, 'other');
    assert.equal(readingBody.reading.exerciseSessions?.[0].customLabel, 'Padel Tennis');
    assert.equal(readingBody.reading.exerciseSessions?.[0].intensity, 'high');

    // Verify aiBridge forwarded user.activity_level and readings[].activity_level
    assert.equal(
      (capturedPredictionPayload as { user?: { activity_level?: string } } | null)?.user?.activity_level,
      'low'
    );
    assert.equal(
      (capturedPredictionPayload as { readings?: { activity_level?: string }[] } | null)?.readings?.[0]
        ?.activity_level,
      'high'
    );

    // Verify PatientRiskSummary.activityLevel prioritizes latestReading?.activityLevel over profile.activityLevel
    const hospDetailRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/hospitals/h1/patients/${profile.id}`,
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(hospDetailRes.status, 200);
    assert.equal(
      (hospDetailRes.json() as { patient: { activityLevel?: string } }).patient.activityLevel,
      'high'
    );

    // Verify aiProxy & hospitalAi forward reading activity_level & exercise session custom_label/intensity
    let capturedChatPayload: Record<string, unknown> | null = null;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      capturedChatPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ reply: 'Great workout!', live_ai: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/${profile.id}/chat`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { message: 'How was my workout?' },
    });
    assert.equal(
      (capturedChatPayload as { user?: { activity_level?: string } } | null)?.user?.activity_level,
      'low'
    );
    assert.equal(
      (capturedChatPayload as { recent_readings?: { activity_level?: string }[] } | null)
        ?.recent_readings?.[0]?.activity_level,
      'high'
    );

    await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ai/chat`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { message: 'Check Zaid activity' },
    });
    const hospPatSent = (
      capturedChatPayload as {
        patient?: {
          activity_level?: string;
          readings?: {
            activity_level?: string;
            exercise_sessions?: { custom_label?: string; intensity?: string }[];
          }[];
        };
      } | null
    )?.patient;
    assert.equal(hospPatSent?.activity_level, 'low');
    assert.equal(hospPatSent?.readings?.[0]?.activity_level, 'high');
    assert.equal(hospPatSent?.readings?.[0]?.exercise_sessions?.[0]?.custom_label, 'Padel Tennis');
    assert.equal(hospPatSent?.readings?.[0]?.exercise_sessions?.[0]?.intensity, 'high');

    // Verify inference fallback when neither profile nor reading sets activityLevel
    const inferredReg = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-24@example.invalid',
        password: 'InferredPass2026!',
        name: 'Inferred User',
        age: 40,
        weight: 72,
        height: 172,
        pairCode: 'KFSH-2026',
      },
    });
    const inferredId = (inferredReg.json() as { profile: { id: string } }).profile.id;
    const inferredToken = (inferredReg.json() as { token: string }).token;
    await injectRequest(app, {
      method: 'POST',
      url: `/api/health-data/${inferredId}/readings`,
      headers: { Authorization: `Bearer ${inferredToken}` },
      body: { steps: 4800, activeMinutes: 30 },
    });
    const inferredSummaryRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/hospitals/h1/patients/${inferredId}`,
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(
      (inferredSummaryRes.json() as { patient: { activityLevel?: string } }).patient.activityLevel,
      'moderate'
    );
  } finally {
    globalThis.fetch = origFetch;
    httpServer.close();
  }
});

test('SQLite ensureColumns migrates legacy profiles and health_readings tables to support activity_level cleanly', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-legacy-activity-mig-'));
  const dbFile = path.join(tempDir, 'legacy.db');

  try {
    // Create a legacy SQLite DB missing profiles.activity_level, health_readings.activity_level, and ai_chat_messages
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        name_ar TEXT,
        phone TEXT,
        whatsapp TEXT,
        mrn TEXT,
        national_id TEXT,
        gender TEXT,
        date_of_birth TEXT,
        blood_type TEXT,
        city TEXT,
        timezone TEXT,
        timezone_offset_minutes INTEGER,
        age INTEGER NOT NULL,
        weight REAL NOT NULL,
        height REAL NOT NULL,
        conditions_json TEXT NOT NULL,
        diabetes_type TEXT,
        allergies_json TEXT NOT NULL,
        insurance_provider TEXT,
        medications_json TEXT NOT NULL,
        emergency_contacts_json TEXT NOT NULL,
        language TEXT NOT NULL,
        onboarding_completed INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE health_readings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        bp_systolic INTEGER,
        bp_diastolic INTEGER,
        bpm INTEGER,
        resting_bpm INTEGER,
        glucose_mg_dl REAL,
        spo2 REAL,
        weight REAL,
        steps INTEGER,
        active_minutes INTEGER,
        mood_score INTEGER,
        symptoms_json TEXT,
        medication_taken INTEGER,
        source TEXT NOT NULL,
        notes TEXT,
        fasting_status TEXT NOT NULL
      );
      INSERT INTO profiles (
        id, email, role, name, age, weight, height, conditions_json,
        allergies_json, medications_json, emergency_contacts_json, language,
        onboarding_completed, created_at
      ) VALUES (
        'p-legacy', 'test-user-25@example.invalid', 'patient', 'Legacy User', 48, 75, 172, '[]',
        '[]', '[]', '[]', 'en', 1, '2026-12-01T00:00:00.000Z'
      );
      INSERT INTO health_readings (
        id, user_id, timestamp, bp_systolic, bp_diastolic, steps, source, fasting_status
      ) VALUES (
        'r-legacy', 'p-legacy', '2026-12-01T08:00:00.000Z', 124, 80, 5200, 'manual', 'not_fasting'
      );
    `);
    legacy.close();

    // Open with SqliteStore -> ensureColumns must add activity_level without dropping existing rows
    const migrated1 = new SqliteStore(dbFile);
    const existingProfile = migrated1.getProfile('p-legacy');
    assert.ok(existingProfile);
    assert.equal(existingProfile.activityLevel, undefined);
    const existingReading = migrated1.listReadings('p-legacy')[0];
    assert.equal(existingReading.steps, 5200);
    assert.equal(existingReading.activityLevel, undefined);

    migrated1.saveProfile({ ...existingProfile, activityLevel: 'moderate' });
    migrated1.addReading({
      ...existingReading,
      activityLevel: 'high',
      exerciseSessions: [
        {
          id: 'ex-legacy',
          type: 'other',
          customLabel: 'Rowing Ergometer',
          intensity: 'high',
          title: 'Morning Erg Session',
          startTime: '2026-12-01T07:00:00.000Z',
          durationMinutes: 30,
          caloriesBurned: 320,
        },
      ],
    });
    migrated1.close();

    const migrated2 = new SqliteStore(dbFile);
    assert.equal(migrated2.getProfile('p-legacy')?.activityLevel, 'moderate');
    const reloadedReading = migrated2.listReadings('p-legacy')[0];
    assert.equal(reloadedReading.activityLevel, 'high');
    assert.equal(reloadedReading.exerciseSessions?.[0].customLabel, 'Rowing Ergometer');
    assert.equal(reloadedReading.exerciseSessions?.[0].intensity, 'high');
    migrated2.close();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

interface CapturedSocketEvent {
  event: string;
  payload: Record<string, unknown>;
}

async function connectHospitalSocketClient(
  port: number,
  token: string,
  hospitalId: string,
  isJoined: () => boolean
): Promise<{
  events: CapturedSocketEvent[];
  waitForEvent: (
    predicate: (ev: CapturedSocketEvent) => boolean,
    timeoutMs?: number
  ) => Promise<CapturedSocketEvent>;
  close: () => Promise<void>;
}> {
  const WsCtor = (
    globalThis as unknown as {
      WebSocket: new (url: string) => {
        send: (data: string) => void;
        close: () => void;
        readyState: number;
        addEventListener: (type: string, fn: (ev: { data?: unknown }) => void) => void;
      };
    }
  ).WebSocket;

  const events: CapturedSocketEvent[] = [];
  const waiters: Array<{
    predicate: (ev: CapturedSocketEvent) => boolean;
    resolve: (ev: CapturedSocketEvent) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const ws = new WsCtor(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);

  await new Promise<void>((resolve, reject) => {
    const handshakeTimeout = setTimeout(() => {
      reject(new Error(`Timed out connecting Socket.IO client for ${hospitalId}`));
    }, 5000);

    ws.addEventListener('error', () => {
      clearTimeout(handshakeTimeout);
      reject(new Error(`WebSocket error for ${hospitalId}`));
    });

    ws.addEventListener('message', (msg) => {
      const text = String(msg.data ?? '');
      if (text === '2') {
        ws.send('3');
        return;
      }
      if (text.startsWith('0')) {
        ws.send(`40${JSON.stringify({ token })}`);
        return;
      }
      if (text.startsWith('40')) {
        ws.send(`42${JSON.stringify(['join:hospital', hospitalId])}`);
        const pollRoom = setInterval(() => {
          if (isJoined()) {
            clearInterval(pollRoom);
            clearTimeout(handshakeTimeout);
            resolve();
          }
        }, 10);
        return;
      }
      if (text.startsWith('42')) {
        const parsed = JSON.parse(text.slice(2)) as [string, Record<string, unknown>];
        const captured: CapturedSocketEvent = { event: parsed[0], payload: parsed[1] };
        events.push(captured);
        for (let i = waiters.length - 1; i >= 0; i--) {
          if (waiters[i].predicate(captured)) {
            const w = waiters.splice(i, 1)[0];
            clearTimeout(w.timer);
            w.resolve(captured);
          }
        }
      }
    });
  });

  const waitForEvent = (
    predicate: (ev: CapturedSocketEvent) => boolean,
    timeoutMs = 3000
  ): Promise<CapturedSocketEvent> => {
    const existing = events.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.timer === timer);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error('Timed out waiting for Socket.IO event'));
      }, timeoutMs);
      waiters.push({ predicate, resolve, reject, timer });
    });
  };

  const close = async () => {
    for (const w of waiters) clearTimeout(w.timer);
    waiters.length = 0;
    await new Promise<void>((resolve) => {
      if (ws.readyState >= 2) {
        resolve();
        return;
      }
      const done = setTimeout(resolve, 250);
      ws.addEventListener('close', () => {
        clearTimeout(done);
        resolve();
      });
      ws.close();
    });
  };

  return { events, waitForEvent, close };
}

test('Socket.IO pushes patient:updated to linked hospital rooms across patient/hospital mutations and respects hospitalSharing', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();

  const store = getStore();
  store.saveHospital({
    id: 'h2',
    name: 'Jeddah Specialist Hospital',
    type: 'hospital',
    country: 'SA',
    city: 'Jeddah',
    contactEmail: 'test-user-26@example.invalid',
    pairCode: 'JED-2026',
  });

  const { httpServer, io } = createApiApp({ enableScheduler: false });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const origFetch = globalThis.fetch;

  const staffH1Token = signAuthToken({
    sub: 'staff-1',
    role: 'physician',
    hospitalId: 'h1',
    email: 'physician1@example.invalid',
    permissions: [
      'edit_patient_clinical',
      'edit_patient_basic',
      'manage_alerts',
      'generate_reports',
      'run_ai_commands',
    ],
  });
  const staffH2Token = signAuthToken({
    sub: 'staff-h2',
    role: 'physician',
    hospitalId: 'h2',
    email: 'test-user-27@example.invalid',
  });

  let h1Client: Awaited<ReturnType<typeof connectHospitalSocketClient>> | null = null;
  let h2Client: Awaited<ReturnType<typeof connectHospitalSocketClient>> | null = null;

  try {
    h1Client = await connectHospitalSocketClient(
      port,
      staffH1Token,
      'h1',
      () => (io.sockets.adapter.rooms.get('hospital:h1')?.size ?? 0) >= 1
    );
    h2Client = await connectHospitalSocketClient(
      port,
      staffH2Token,
      'h2',
      () => (io.sockets.adapter.rooms.get('hospital:h2')?.size ?? 0) >= 1
    );

    // Register a fresh patient linked to h1 via KFSH-2026
    const regRes = await fetch(`${baseUrl}/api/auth/patient/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'test-user-28@example.invalid',
        password: 'RealTimePass2026!',
        name: 'Salma Al-Harbi',
        pairCode: 'KFSH-2026',
        conditions: ['hypertension'],
      }),
    });
    assert.equal(regRes.status, 201);
    const { profile, token: patientToken } = (await regRes.json()) as {
      profile: { id: string };
      token: string;
    };
    const patientId = profile.id;
    const patHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken}`,
    };
    const h1Headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffH1Token}`,
    };

    const expectUpdatedEvent = async (kind: string, action: () => Promise<void>) => {
      const startIdx = h1Client!.events.length;
      await action();
      const matched = await h1Client!.waitForEvent((ev) => {
        const idx = h1Client!.events.indexOf(ev);
        return (
          idx >= startIdx &&
          ev.event === 'patient:updated' &&
          ev.payload.userId === patientId &&
          ev.payload.kind === kind
        );
      });
      assert.equal(typeof matched.payload.updatedAt, 'string');
      assert.ok(!Number.isNaN(Date.parse(String(matched.payload.updatedAt))));
    };

    // 1. Reading triggers prediction alert:new AND patient:updated (preserving emitHospitalAlert)
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : String((input as { url?: string })?.url || input);
      if (url.includes('/predictions/daily')) {
        return new Response(
          JSON.stringify({
            user_id: patientId,
            predicted_for: '2026-12-02',
            phase: 'baseline_gemini',
            training_days_count: 1,
            overall_risk_score: 0.85,
            health_score: 15,
            risk_level: 'critical',
            metric_scores: { blood_pressure: 88 },
            anomalies: ['Elevated BP'],
            gemini_narrative: 'Critical BP spike detected.',
            recommended_actions: ['Contact physician'],
            should_notify_hospital: true,
            should_trigger_checkin: false,
            should_notify_family: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/nutrition/analyze-meal')) {
        return new Response(
          JSON.stringify({
            total_calories: 380,
            total_carbs: 32,
            total_sodium: 410,
            total_sugar: 6,
            total_saturated_fat: 5,
            ai_impact_note: 'Low-sodium meal logged.',
            live_ai: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return origFetch(input as never, init);
    }) as typeof fetch;

    const preAlertIdx = h1Client.events.length;
    await expectUpdatedEvent('reading', async () => {
      const r = await origFetch(`${baseUrl}/api/health-data/${patientId}/readings`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({ bpSystolic: 175, bpDiastolic: 105, restingBpm: 92 }),
      });
      assert.equal(r.status, 201);
    });
    const alertEv = await h1Client.waitForEvent((ev) => {
      const idx = h1Client!.events.indexOf(ev);
      return idx >= preAlertIdx && ev.event === 'alert:new' && ev.payload.userId === patientId;
    });
    const createdAlertId = String(alertEv.payload.id);

    // 2. Sleep, food, and Health Connect sync
    await expectUpdatedEvent('sleep', async () => {
      const r = await origFetch(`${baseUrl}/api/health-data/${patientId}/sleep`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({
          startTime: '2026-12-01T22:00:00.000Z',
          endTime: '2026-12-02T06:00:00.000Z',
          durationMinutes: 480,
          score: 88,
        }),
      });
      assert.equal(r.status, 201);
    });

    await expectUpdatedEvent('food', async () => {
      const r = await origFetch(`${baseUrl}/api/health-data/${patientId}/food`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({
          mealType: 'breakfast',
          totalCalories: 310,
          totalCarbs: 35,
          totalSodium: 220,
          totalSugar: 8,
          totalSaturatedFat: 4,
        }),
      });
      assert.equal(r.status, 201);
    });

    await expectUpdatedEvent('health_connect', async () => {
      const r = await origFetch(`${baseUrl}/api/health-data/${patientId}/sync-health-connect`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({
          readings: [{ steps: 6200, restingBpm: 70 }],
          sleepSessions: [],
          foodLogs: [],
        }),
      });
      assert.equal(r.status, 200);
    });

    // 3. AI analyze-meal
    await expectUpdatedEvent('meal', async () => {
      const r = await origFetch(`${baseUrl}/api/ai/${patientId}/analyze-meal`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({ description: 'Grilled salmon salad', mealType: 'lunch' }),
      });
      assert.equal(r.status, 201);
    });

    // 4. Features / check-in config / check-in respond / Ramadan
    await expectUpdatedEvent('checkin_config', async () => {
      const r = await origFetch(`${baseUrl}/api/users/${patientId}/checkin/config`, {
        method: 'PUT',
        headers: patHeaders,
        body: JSON.stringify({ intervalHours: 8 }),
      });
      assert.equal(r.status, 200);
    });

    const trigRes = await origFetch(`${baseUrl}/api/users/${patientId}/checkin/trigger`, {
      method: 'POST',
      headers: patHeaders,
      body: JSON.stringify({ triggerReason: 'scheduled' }),
    });
    assert.equal(trigRes.status, 201);
    const { event: checkInEvent } = (await trigRes.json()) as { event: { id: string } };

    await expectUpdatedEvent('checkin_responded', async () => {
      const r = await origFetch(`${baseUrl}/api/users/${patientId}/checkin/respond`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({ eventId: checkInEvent.id }),
      });
      assert.equal(r.status, 200);
    });

    await expectUpdatedEvent('ramadan', async () => {
      const r = await origFetch(`${baseUrl}/api/users/${patientId}/ramadan`, {
        method: 'PUT',
        headers: patHeaders,
        body: JSON.stringify({ enabled: true, suhoorTime: '04:20', iftarTime: '18:25' }),
      });
      assert.equal(r.status, 200);
    });

    await expectUpdatedEvent('features', async () => {
      const r = await origFetch(`${baseUrl}/api/users/${patientId}/features`, {
        method: 'PATCH',
        headers: patHeaders,
        body: JSON.stringify({ dailyReminders: false }),
      });
      assert.equal(r.status, 200);
    });

    // 5. Auth profile & contacts
    await expectUpdatedEvent('profile', async () => {
      const r = await origFetch(`${baseUrl}/api/auth/profile/${patientId}`, {
        method: 'PATCH',
        headers: patHeaders,
        body: JSON.stringify({ weight: 69, activityLevel: 'moderate' }),
      });
      assert.equal(r.status, 200);
    });

    let addedContactId = '';
    await expectUpdatedEvent('contacts', async () => {
      const r = await origFetch(`${baseUrl}/api/auth/profile/${patientId}/contacts`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({ name: 'Omar', relation: 'Brother', phone: '+00000000000' }),
      });
      assert.equal(r.status, 201);
      addedContactId = ((await r.json()) as { contact: { id: string } }).contact.id;
    });

    await expectUpdatedEvent('contacts', async () => {
      const r = await origFetch(
        `${baseUrl}/api/auth/profile/${patientId}/contacts/${addedContactId}`,
        { method: 'DELETE', headers: patHeaders }
      );
      assert.equal(r.status, 200);
    });
    const restoredContact = await origFetch(`${baseUrl}/api/auth/profile/${patientId}/contacts`, {
      method: 'POST',
      headers: patHeaders,
      body: JSON.stringify({ name: 'Omar', relation: 'Brother', phone: '+00000000000' }),
    });
    assert.equal(restoredContact.status, 201);

    // 6. Hospital chart edits, notes, and alert acknowledgement
    await expectUpdatedEvent('note', async () => {
      const r = await origFetch(`${baseUrl}/api/hospitals/h1/patients/${patientId}/notes`, {
        method: 'POST',
        headers: h1Headers,
        body: JSON.stringify({ note: 'Follow up in 48 hours.' }),
      });
      assert.equal(r.status, 201);
    });

    await expectUpdatedEvent('profile', async () => {
      const r = await origFetch(`${baseUrl}/api/hospitals/h1/patients/${patientId}`, {
        method: 'PATCH',
        headers: h1Headers,
        body: JSON.stringify({ city: 'Riyadh' }),
      });
      assert.equal(r.status, 200);
    });

    await expectUpdatedEvent('alert_acknowledged', async () => {
      const r = await origFetch(`${baseUrl}/api/hospitals/alerts/${createdAlertId}/acknowledge`, {
        method: 'POST',
        headers: h1Headers,
      });
      assert.equal(r.status, 200);
    });

    // 6b. SOS & alert_family_notified emit patient:updated
    await expectUpdatedEvent('sos', async () => {
      const r = await origFetch(`${baseUrl}/api/sos/${patientId}`, {
        method: 'POST',
        headers: patHeaders,
        body: JSON.stringify({ note: 'Socket SOS test' }),
      });
      assert.equal(r.status, 201);
    });
    const sosAlertEv = await h1Client.waitForEvent((ev) => {
      const idx = h1Client!.events.indexOf(ev);
      return (
        idx >= preAlertIdx &&
        ev.event === 'alert:new' &&
        ev.payload.userId === patientId &&
        ev.payload.triggerSource === 'manual_sos_button'
      );
    });
    const sosCreatedAlertId = String(sosAlertEv.payload.id);

    await expectUpdatedEvent('alert_family_notified', async () => {
      const r = await origFetch(`${baseUrl}/api/hospitals/h1/patients/${patientId}/ping-family`, {
        method: 'POST',
        headers: h1Headers,
        body: JSON.stringify({ alertId: sosCreatedAlertId, markManualDispatched: true }),
      });
      assert.equal(r.status, 200);
    });

    // 7. Hospital sharing disabled: MUST suppress patient:updated emissions to h1
    const countBeforeRevoke = h1Client.events.filter((e) => e.event === 'patient:updated').length;

    const disableSharingRes = await origFetch(`${baseUrl}/api/users/${patientId}/features`, {
      method: 'PATCH',
      headers: patHeaders,
      body: JSON.stringify({ hospitalSharing: false }),
    });
    assert.equal(disableSharingRes.status, 200);

    const suppressedReadingRes = await origFetch(`${baseUrl}/api/health-data/${patientId}/readings`, {
      method: 'POST',
      headers: patHeaders,
      body: JSON.stringify({ bpSystolic: 132, bpDiastolic: 84 }),
    });
    assert.equal(suppressedReadingRes.status, 201);

    const suppressedProfileRes = await origFetch(`${baseUrl}/api/auth/profile/${patientId}`, {
      method: 'PATCH',
      headers: patHeaders,
      body: JSON.stringify({ weight: 68 }),
    });
    assert.equal(suppressedProfileRes.status, 200);

    const suppressedMealRes = await origFetch(`${baseUrl}/api/ai/${patientId}/analyze-meal`, {
      method: 'POST',
      headers: patHeaders,
      body: JSON.stringify({ description: 'Oatmeal bowl', mealType: 'breakfast' }),
    });
    assert.equal(suppressedMealRes.status, 201);

    await new Promise((r) => setTimeout(r, 80));
    const countAfterSuppressed = h1Client.events.filter((e) => e.event === 'patient:updated').length;
    assert.equal(
      countAfterSuppressed,
      countBeforeRevoke,
      'patient:updated must NOT emit when hospitalSharing is false'
    );

    // Re-enabling hospitalSharing resumes live updates
    await expectUpdatedEvent('features', async () => {
      const r = await origFetch(`${baseUrl}/api/users/${patientId}/features`, {
        method: 'PATCH',
        headers: patHeaders,
        body: JSON.stringify({ hospitalSharing: true }),
      });
      assert.equal(r.status, 200);
    });

    // Unlinked hospital h2 must NEVER receive patient:updated for h1-only patient
    assert.equal(
      h2Client.events.filter((e) => e.event === 'patient:updated').length,
      0,
      'Unlinked hospital h2 must not receive patient:updated events'
    );

    // Default router exports work safely with no-op fallback when imported directly
    assert.equal(typeof hospitalRouter, 'function');
    assert.equal(typeof authRouter, 'function');
    assert.equal(typeof aiProxyRouter, 'function');
    assert.equal(typeof createHospitalRouter(), 'function');
    assert.equal(typeof createAuthRouter(), 'function');
    assert.equal(typeof createAiProxyRouter(), 'function');
  } finally {
    globalThis.fetch = origFetch;
    await h1Client?.close();
    await h2Client?.close();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  }
});

test('National ID / Iqama validation, auto-inference, hospital intake/edit, search, and SQLite persistence & migration', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-national-id-test-'));
  const dbFile = path.join(tempDir, 'national-id.db');

  try {
    // 1. Legacy SQLite migration adds profiles.id_type and alerts.trigger_source / family_notified_at / family_notified_by
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        name_ar TEXT,
        phone TEXT,
        whatsapp TEXT,
        mrn TEXT,
        national_id TEXT,
        gender TEXT,
        date_of_birth TEXT,
        blood_type TEXT,
        city TEXT,
        timezone TEXT,
        timezone_offset_minutes INTEGER,
        age INTEGER NOT NULL,
        weight REAL NOT NULL,
        height REAL NOT NULL,
        conditions_json TEXT NOT NULL,
        diabetes_type TEXT,
        allergies_json TEXT NOT NULL,
        insurance_provider TEXT,
        medications_json TEXT NOT NULL,
        emergency_contacts_json TEXT NOT NULL,
        language TEXT NOT NULL,
        onboarding_completed INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE alerts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        level TEXT NOT NULL,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        message_ar TEXT,
        channels_json TEXT NOT NULL,
        hospital_notified INTEGER NOT NULL,
        family_notified INTEGER NOT NULL,
        acknowledged_at TEXT,
        acknowledged_by TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO profiles (
        id, email, role, name, national_id, age, weight, height, conditions_json,
        allergies_json, medications_json, emergency_contacts_json, language,
        onboarding_completed, created_at
      ) VALUES (
        'p-legacy-id', 'test-user-29@example.invalid', 'patient', 'Legacy ID User', '2098765432', 45, 72, 170, '[]',
        '[]', '[]', '[]', 'en', 1, '2026-12-01T00:00:00.000Z'
      );
      INSERT INTO alerts (
        id, user_id, level, type, message, channels_json, hospital_notified, family_notified, created_at
      ) VALUES (
        'al-legacy', 'p-legacy-id', 'high', 'prediction', 'Legacy alert', '["push"]', 1, 0, '2026-12-01T01:00:00.000Z'
      );
    `);
    legacy.close();

    const migratedStore = new SqliteStore(dbFile);
    setStore(migratedStore);
    const legacyLoaded = migratedStore.getProfile('p-legacy-id');
    assert.equal(legacyLoaded?.nationalId, '2098765432');
    assert.equal(legacyLoaded?.idType, undefined);
    const legacyAlert = migratedStore.getAlertById('al-legacy');
    assert.equal(legacyAlert?.triggerSource, undefined);
    assert.equal(legacyAlert?.familyNotifiedAt, undefined);
    assert.equal(legacyAlert?.familyNotifiedBy, undefined);

    // Clear legacy fixture and seed fresh demo data on migrated schema
    migratedStore.clearAllTables();
    seedDemoHospitalDataIfEmpty(migratedStore);
    assert.equal(migratedStore.getProfile('p-101')?.idType, undefined);
    assert.equal(migratedStore.getAlertById('al-101')?.triggerSource, 'clinical_ai');
    assert.equal(migratedStore.getAlertById('al-104')?.triggerSource, 'auto_missed_checkin');

    // Verify backfill fills missing idType without overwriting explicit custom idType
    const p101Seeded = migratedStore.getProfile('p-101')!;
    migratedStore.saveProfile({ ...p101Seeded, idType: undefined });
    const p102Seeded = migratedStore.getProfile('p-102')!;
    migratedStore.saveProfile({ ...p102Seeded, idType: 'iqama' });
    seedDemoHospitalDataIfEmpty(migratedStore);
    assert.equal(migratedStore.getProfile('p-101')?.idType, undefined);
    assert.equal(migratedStore.getProfile('p-102')?.idType, 'iqama');

    const { app, httpServer } = createApiApp({ enableScheduler: false });
    try {
      const staffToken = signAuthToken({
        sub: 'staff-1',
        role: 'physician',
        hospitalId: 'h1',
        email: 'physician1@example.invalid',
      });

      // 2. Registration validates nationalId (6-24 alphanumeric) and auto-infers vs preserves idType
      const badReg = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/register',
        body: {
          email: 'test-user-30@example.invalid',
          password: 'Password123!',
          name: 'Bad NID',
          nationalId: '123',
        },
      });
      assert.equal(badReg.status, 400);

      const badCharsReg = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/register',
        body: {
          email: 'test-user-31@example.invalid',
          password: 'Password123!',
          name: 'Bad Chars',
          nationalId: '1048-2910',
        },
      });
      assert.equal(badCharsReg.status, 400);

      // Starts with '2' & omitted idType -> auto-infers 'iqama'
      const iqamaReg = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/register',
        body: {
          email: 'test-user-32@example.invalid',
          password: 'Password123!',
          name: 'Tariq Iqama',
          nationalId: '2145678901',
          pairCode: 'KFSH-2026',
        },
      });
      assert.equal(iqamaReg.status, 201);
      const iqamaBody = iqamaReg.json() as {
        profile: { id: string; nationalId?: string; idType?: string };
        token: string;
      };
      assert.equal(iqamaBody.profile.nationalId, '2145678901');
      assert.equal(iqamaBody.profile.idType, 'iqama');

      // Explicit idType preserved even if prefix differs
      const explicitReg = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/register',
        body: {
          email: 'test-user-33@example.invalid',
          password: 'Password123!',
          name: 'Explicit ID',
          nationalId: '1122334455',
          idType: 'iqama',
        },
      });
      assert.equal(explicitReg.status, 201);
      const explicitRegBody = explicitReg.json() as {
        profile: { id: string; nationalId?: string; idType?: string };
      };
      assert.equal(explicitRegBody.profile.nationalId, '1122334455');
      assert.equal(explicitRegBody.profile.idType, 'iqama');

      // Empty string idType preprocesses to null and auto-infers 'national_id' for '1...'
      const emptyTypeReg = await injectRequest(app, {
        method: 'POST',
        url: '/api/auth/patient/register',
        body: {
          email: 'test-user-34@example.invalid',
          password: 'Password123!',
          name: 'Auto NID',
          nationalId: '1098112233',
          idType: '',
        },
      });
      assert.equal(emptyTypeReg.status, 201);
      assert.equal(
        (emptyTypeReg.json() as { profile: { idType?: string } }).profile.idType,
        'national_id'
      );

      // 3. Profile PATCH validates, updates, preserves when omitted, and clears cleanly
      const patchInvalid = await injectRequest(app, {
        method: 'PATCH',
        url: `/api/auth/profile/${iqamaBody.profile.id}`,
        headers: { Authorization: `Bearer ${iqamaBody.token}` },
        body: { nationalId: '99' },
      });
      assert.equal(patchInvalid.status, 400);

      // Unrelated patch preserves nationalId + idType
      const patchName = await injectRequest(app, {
        method: 'PATCH',
        url: `/api/auth/profile/${iqamaBody.profile.id}`,
        headers: { Authorization: `Bearer ${iqamaBody.token}` },
        body: { city: 'Jeddah' },
      });
      assert.equal(patchName.status, 200);
      assert.equal(
        (patchName.json() as { profile: { nationalId?: string; idType?: string } }).profile.nationalId,
        '2145678901'
      );
      assert.equal(
        (patchName.json() as { profile: { nationalId?: string; idType?: string } }).profile.idType,
        'iqama'
      );

      // Update nationalId to '1...' without idType -> auto-infers 'national_id'
      const patchToNationalId = await injectRequest(app, {
        method: 'PATCH',
        url: `/api/auth/profile/${iqamaBody.profile.id}`,
        headers: { Authorization: `Bearer ${iqamaBody.token}` },
        body: { nationalId: '1088776655' },
      });
      assert.equal(patchToNationalId.status, 200);
      assert.equal(
        (patchToNationalId.json() as { profile: { nationalId?: string; idType?: string } }).profile
          .nationalId,
        '1088776655'
      );
      assert.equal(
        (patchToNationalId.json() as { profile: { nationalId?: string; idType?: string } }).profile
          .idType,
        'national_id'
      );

      // Clear nationalId via null -> clears both nationalId and idType
      const patchClear = await injectRequest(app, {
        method: 'PATCH',
        url: `/api/auth/profile/${iqamaBody.profile.id}`,
        headers: { Authorization: `Bearer ${iqamaBody.token}` },
        body: { nationalId: null },
      });
      assert.equal(patchClear.status, 200);
      assert.equal(
        (patchClear.json() as { profile: { nationalId?: string } }).profile.nationalId,
        undefined
      );
      assert.equal((patchClear.json() as { profile: { idType?: string } }).profile.idType, undefined);

      // 4. Hospital intake creation, edit, and search by nationalId
      const badIntake = await injectRequest(app, {
        method: 'POST',
        url: '/api/hospitals/h1/patients',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          email: 'test-user-35@example.invalid',
          name: 'Bad Intake',
          age: 50,
          weight: 70,
          height: 170,
          nationalId: '1234',
        },
      });
      assert.equal(badIntake.status, 400);

      const intakeRes = await injectRequest(app, {
        method: 'POST',
        url: '/api/hospitals/h1/patients',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          email: 'test-user-36@example.invalid',
          name: 'Saeed Al-Yamani',
          age: 52,
          weight: 80,
          height: 175,
          nationalId: '2299887766',
        },
      });
      assert.equal(intakeRes.status, 201);
      const intakePatient = (
        intakeRes.json() as {
          patient: { userId: string; nationalId?: string; idType?: string };
        }
      ).patient;
      assert.equal(intakePatient.nationalId, '2299887766');
      assert.equal(intakePatient.idType, 'iqama');

      // Search by nationalId (partial and exact)
      const searchRes = await injectRequest(app, {
        method: 'GET',
        url: '/api/hospitals/h1/patients?q=229988',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(searchRes.status, 200);
      const searchPatients = (
        searchRes.json() as {
          patients: { userId: string; nationalId?: string; idType?: string }[];
        }
      ).patients;
      assert.equal(searchPatients.length, 1);
      assert.equal(searchPatients[0].userId, intakePatient.userId);
      assert.equal(searchPatients[0].nationalId, '2299887766');
      assert.equal(searchPatients[0].idType, 'iqama');

      // Hospital PATCH updates nationalId + explicit idType and reflects in summary
      const hospEdit = await injectRequest(app, {
        method: 'PATCH',
        url: `/api/hospitals/h1/patients/${intakePatient.userId}`,
        headers: { Authorization: `Bearer ${staffToken}` },
        body: { nationalId: '2300112233', idType: 'iqama' },
      });
      assert.equal(hospEdit.status, 200);
      const hospEditBody = hospEdit.json() as {
        patient: { nationalId?: string; idType?: string };
        profile: { nationalId?: string; idType?: string };
      };
      assert.equal(hospEditBody.patient.nationalId, '2300112233');
      assert.equal(hospEditBody.patient.idType, 'iqama');
      assert.equal(hospEditBody.profile.nationalId, '2300112233');
      assert.equal(hospEditBody.profile.idType, 'iqama');

      // 5. Reopen SQLite from disk and verify nationalId + idType persisted cleanly
      migratedStore.close();
      const reopened = new SqliteStore(dbFile);
      setStore(reopened);
      const reloadedProfile = reopened.getProfile(intakePatient.userId);
      assert.equal(reloadedProfile?.nationalId, '2300112233');
      assert.equal(reloadedProfile?.idType, 'iqama');
    } finally {
      httpServer.close();
    }
  } finally {
    resetMemoryOrSqliteDb(':memory:');
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Check-in 1h interval config, hospital PatientRiskSummary checkInStatus visibility, and dynamic scheduler tick', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  try {
    const staffToken = signAuthToken({
      sub: 'staff-1',
      role: 'physician',
      hospitalId: 'h1',
      email: 'physician1@example.invalid',
    });

    const regRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-37@example.invalid',
        password: 'Password123!',
        name: 'Faisal Checkin',
        pairCode: 'KFSH-2026',
      },
    });
    assert.equal(regRes.status, 201);
    const { profile, token: patientToken } = regRes.json() as {
      profile: { id: string };
      token: string;
    };

    // Configure 1-hour interval and 5-minute grace period
    const cfgRes = await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${profile.id}/checkin/config`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        enabled: true,
        intervalHours: 1,
        gracePeriodMinutes: 5,
        sleepAware: false,
      },
    });
    assert.equal(cfgRes.status, 200);
    const cfgBody = cfgRes.json() as {
      config: { intervalHours: number; gracePeriodMinutes: number; enabled: boolean };
    };
    assert.equal(cfgBody.config.intervalHours, 1);
    assert.equal(cfgBody.config.gracePeriodMinutes, 5);

    // Invalid intervalHours rejected
    const badCfgRes = await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${profile.id}/checkin/config`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { intervalHours: 3 },
    });
    assert.equal(badCfgRes.status, 400);

    // Hospital patient detail & list reflect checkInStatus.enabled, emergencyCheckinFeatureEnabled, intervalHours, gracePeriodMinutes
    const detailRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/hospitals/h1/patients/${profile.id}`,
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(detailRes.status, 200);
    const detailSummary = (
      detailRes.json() as {
        patient: {
          checkInStatus?: {
            enabled?: boolean;
            emergencyCheckinFeatureEnabled?: boolean;
            intervalHours?: number;
            gracePeriodMinutes?: number;
          };
        };
      }
    ).patient;
    assert.equal(detailSummary.checkInStatus?.enabled, true);
    assert.equal(detailSummary.checkInStatus?.emergencyCheckinFeatureEnabled, true);
    assert.equal(detailSummary.checkInStatus?.intervalHours, 1);
    assert.equal(detailSummary.checkInStatus?.gracePeriodMinutes, 5);

    // Disabling emergencyCheckin feature toggle flips checkInStatus.enabled to false
    const toggleOffRes = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/users/${profile.id}/features`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { emergencyCheckin: false },
    });
    assert.equal(toggleOffRes.status, 200);

    const detailDisabledRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/hospitals/h1/patients/${profile.id}`,
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(detailDisabledRes.status, 200);
    const disabledStatus = (
      detailDisabledRes.json() as {
        patient: {
          checkInStatus?: {
            enabled?: boolean;
            emergencyCheckinFeatureEnabled?: boolean;
            intervalHours?: number;
            gracePeriodMinutes?: number;
          };
        };
      }
    ).patient.checkInStatus;
    assert.equal(disabledStatus?.enabled, false);
    assert.equal(disabledStatus?.emergencyCheckinFeatureEnabled, false);
    assert.equal(disabledStatus?.intervalHours, 1);
    assert.equal(disabledStatus?.gracePeriodMinutes, 5);

    // Re-enable emergencyCheckin and verify dynamic 1-hour interval in background scheduler
    await injectRequest(app, {
      method: 'PATCH',
      url: `/api/users/${profile.id}/features`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { emergencyCheckin: true },
    });

    const createdMs = Date.parse(getStore().getProfile(profile.id)!.createdAt);
    const dueUserIds: string[] = [];
    const scheduler = startBackgroundScheduler(
      {
        emitPatientCheckIn: (uid) => {
          dueUserIds.push(uid);
        },
      },
      60_000
    );
    try {
      // 45 minutes after creation: should NOT trigger 1h check-in yet
      await scheduler.runTick(new Date(createdMs + 45 * 60_000));
      assert.equal(dueUserIds.includes(profile.id), false);

      // 65 minutes after creation: SHOULD trigger 1h check-in
      await scheduler.runTick(new Date(createdMs + 65 * 60_000));
      assert.equal(dueUserIds.includes(profile.id), true);
    } finally {
      scheduler.stop();
    }
  } finally {
    httpServer.close();
  }
});

test('Alert triggerSource distinctions (manual SOS vs auto missed check-in vs clinical AI) and ping-family alert outreach persistence', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dht-alert-outreach-'));
  const dbFile = path.join(tempDir, 'alerts-outreach.db');

  const store1 = new SqliteStore(dbFile);
  setStore(store1);
  seedDemoHospitalDataIfEmpty(store1);
  const { app, httpServer } = createApiApp({ enableScheduler: false });

  const origFetch = globalThis.fetch;
  const prevWaToken = env.whatsappCloudToken;
  const prevWaPhoneId = env.whatsappPhoneNumberId;
  const prevTwilioAccountSid = env.twilioAccountSid;
  const prevTwilioAuthToken = env.twilioAuthToken;

  try {
    env.whatsappCloudToken = '';
    env.whatsappPhoneNumberId = '';
    env.twilioAccountSid = '';
    env.twilioAuthToken = '';

    const staffToken = signAuthToken({
      sub: 'staff-1',
      role: 'physician',
      hospitalId: 'h1',
      email: 'physician1@example.invalid',
    });

    const regRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/register',
      body: {
        email: 'test-user-38@example.invalid',
        password: 'Password123!',
        name: 'Majid Al-Qahtani',
        pairCode: 'KFSH-2026',
        emergencyContacts: [
          {
            name: 'Huda Al-Qahtani',
            relation: 'Wife',
            phone: '+12025550123',
            whatsapp: '+12025550123',
            notifyOn: ['high', 'critical', 'emergency'],
          },
        ],
      },
    });
    assert.equal(regRes.status, 201);
    const { profile, token: patientToken } = regRes.json() as {
      profile: { id: string };
      token: string;
    };

    // 1. Manual SOS button -> triggerSource === 'manual_sos_button'
    const sosRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/sos/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { note: 'Manual SOS pressed during dizziness' },
    });
    assert.equal(sosRes.status, 201);
    const sosAlert = (
      sosRes.json() as {
        alert: {
          id: string;
          triggerSource?: string;
          familyNotified: boolean;
          familyNotifiedAt?: string;
          familyNotifiedBy?: string;
        };
      }
    ).alert;
    assert.equal(sosAlert.triggerSource, 'manual_sos_button');
    assert.equal(sosAlert.familyNotified, false);
    assert.equal(sosAlert.familyNotifiedAt, undefined);

    // 2. Automated missed check-in -> triggerSource === 'auto_missed_checkin'
    await injectRequest(app, {
      method: 'PUT',
      url: `/api/users/${profile.id}/checkin/config`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { enabled: true, intervalHours: 1, gracePeriodMinutes: 5, sleepAware: false },
    });
    const trigRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/users/${profile.id}/checkin/trigger`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { triggerReason: 'scheduled' },
    });
    assert.equal(trigRes.status, 201);

    const evalRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/users/${profile.id}/checkin/evaluate`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { nowIso: new Date(Date.now() + 10 * 60_000).toISOString() },
    });
    assert.equal(evalRes.status, 200);
    const missedAlerts = (
      evalRes.json() as {
        escalatedAlerts: { id: string; triggerSource?: string; familyNotified: boolean }[];
      }
    ).escalatedAlerts;
    assert.equal(missedAlerts.length, 1);
    assert.equal(missedAlerts[0].triggerSource, 'auto_missed_checkin');
    assert.equal(missedAlerts[0].familyNotified, false);

    // 3. Clinical AI prediction alert -> triggerSource === 'clinical_ai'
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          user_id: profile.id,
          predicted_for: '2026-12-02',
          phase: 'baseline_gemini',
          training_days_count: 1,
          overall_risk_score: 0.88,
          health_score: 12,
          risk_level: 'critical',
          metric_scores: { blood_pressure: 90 },
          anomalies: ['High BP'],
          gemini_narrative: 'Critical BP alert from AI.',
          recommended_actions: ['Consult physician'],
          should_notify_hospital: true,
          should_trigger_checkin: false,
          should_notify_family: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const readingRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/health-data/${profile.id}/readings`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { bpSystolic: 180, bpDiastolic: 110, restingBpm: 96 },
    });
    assert.equal(readingRes.status, 201);
    const aiAlerts = store1.listAlerts(profile.id).filter((a) => a.type === 'prediction');
    assert.equal(aiAlerts.length, 1);
    assert.equal(aiAlerts[0].triggerSource, 'clinical_ai');

    // 4. IDOR / 404 guards on ping-family with alertId
    const notFoundPing = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { alertId: 'missing-alert-id' },
    });
    assert.equal(notFoundPing.status, 404);

    const crossPatientPing = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { alertId: 'al-101' }, // belongs to p-101, NOT profile.id
    });
    assert.equal(crossPatientPing.status, 403);

    // 5. Unconfigured ping-family without markManualDispatched does NOT mark familyNotified
    const simPing = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { alertId: sosAlert.id },
    });
    assert.equal(simPing.status, 200);
    const simPingBody = simPing.json() as {
      anySent: boolean;
      simulatedCount: number;
      deliveries: { waMeLink?: string }[];
      updatedAlert?: unknown;
    };
    assert.equal(simPingBody.anySent, false);
    assert.ok(simPingBody.simulatedCount >= 1);
    assert.ok(simPingBody.deliveries[0].waMeLink?.startsWith('https://wa.me/'));
    assert.equal(simPingBody.updatedAlert, undefined);
    assert.equal(store1.getAlertById(sosAlert.id)?.familyNotified, false);

    // 6. Manual outreach confirmation (markManualDispatched: true) marks alert and persists
    const manualPing = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { alertId: sosAlert.id, markManualDispatched: true },
    });
    assert.equal(manualPing.status, 200);
    const manualBody = manualPing.json() as {
      anySent: boolean;
      updatedAlert?: {
        id: string;
        familyNotified: boolean;
        familyNotifiedAt?: string;
        familyNotifiedBy?: string;
        channels: string[];
      };
    };
    assert.equal(manualBody.anySent, false);
    assert.ok(manualBody.updatedAlert);
    assert.equal(manualBody.updatedAlert.id, sosAlert.id);
    assert.equal(manualBody.updatedAlert.familyNotified, true);
    assert.ok(manualBody.updatedAlert.familyNotifiedAt);
    assert.equal(manualBody.updatedAlert.familyNotifiedBy, 'Dr. Nadia Kareem (Manual)');
    assert.ok(manualBody.updatedAlert.channels.includes('whatsapp'));

    // 7. Provider acceptance stays pending until a delivery receipt arrives.
    env.whatsappCloudToken = '';
    env.whatsappPhoneNumberId = '';
    env.twilioAccountSid = 'AC_TEST';
    env.twilioAuthToken = 'auth_test';
    let mockSidCounter = 0;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ sid: `SM_TEST_PING_${++mockSidCounter}`, status: 'queued' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const autoSentPing = await injectRequest(app, {
      method: 'POST',
      url: `/api/hospitals/h1/patients/${profile.id}/ping-family`,
      headers: { Authorization: `Bearer ${staffToken}` },
      body: { alertId: missedAlerts[0].id },
    });
    assert.equal(autoSentPing.status, 200);
    const autoSentBody = autoSentPing.json() as {
      anySent: boolean;
      sentCount: number;
      pendingCount: number;
      updatedAlert?: {
        id: string;
        familyNotified: boolean;
        familyNotifiedAt?: string;
        familyNotifiedBy?: string;
        channels: string[];
      };
    };
    assert.equal(autoSentBody.anySent, false);
    assert.equal(autoSentBody.sentCount, 0);
    assert.equal(autoSentBody.pendingCount, 1);
    assert.equal(autoSentBody.updatedAlert, undefined);
    const confirmAlertDeliveries = (alertId: string) => {
      for (const delivery of store1
        .listNotificationDeliveryStatuses(profile.id)
        .filter((item) => item.alertId === alertId && item.status !== 'delivered')) {
        store1.updateNotificationDeliveryStatus(delivery.providerId, 'delivered');
      }
    };
    confirmAlertDeliveries(missedAlerts[0].id);
    const pingConfirmedAlert = store1.getAlertById(missedAlerts[0].id);
    assert.equal(pingConfirmedAlert?.familyNotified, true);
    assert.equal(pingConfirmedAlert?.familyNotifiedBy, 'Twilio delivery receipt');
    assert.ok(pingConfirmedAlert?.channels.includes('whatsapp'));

    // Verify Auto SOS sets familyNotifiedBy = 'Auto SOS' and Auto Escalation sets 'Auto Escalation' when providers succeed
    const autoSosRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/sos/${profile.id}`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { note: 'Auto SOS with provider configured' },
    });
    assert.equal(autoSosRes.status, 201);
    const autoSosAlert = (
      autoSosRes.json() as {
        alert: {
          id: string;
          triggerSource?: string;
          familyNotified: boolean;
          familyNotifiedAt?: string;
          familyNotifiedBy?: string;
        };
      }
    ).alert;
    assert.equal(autoSosAlert.triggerSource, 'manual_sos_button');
    assert.equal(autoSosAlert.familyNotified, false);
    confirmAlertDeliveries(autoSosAlert.id);
    assert.equal(store1.getAlertById(autoSosAlert.id)?.familyNotified, true);

    // Verify Auto Escalation sets familyNotifiedBy = 'Auto Escalation' when providers succeed
    const trigAutoEsc = await injectRequest(app, {
      method: 'POST',
      url: `/api/users/${profile.id}/checkin/trigger`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { triggerReason: 'scheduled' },
    });
    assert.equal(trigAutoEsc.status, 201);
    const evalAutoEsc = await injectRequest(app, {
      method: 'POST',
      url: `/api/users/${profile.id}/checkin/evaluate`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { nowIso: new Date(Date.now() + 10 * 60_000).toISOString() },
    });
    assert.equal(evalAutoEsc.status, 200);
    const autoEscAlert = (
      evalAutoEsc.json() as {
        escalatedAlerts: {
          id: string;
          triggerSource?: string;
          familyNotified: boolean;
          familyNotifiedAt?: string;
          familyNotifiedBy?: string;
        }[];
      }
    ).escalatedAlerts[0];
    assert.equal(autoEscAlert.triggerSource, 'auto_missed_checkin');
    assert.equal(autoEscAlert.familyNotified, false);
    confirmAlertDeliveries(autoEscAlert.id);
    assert.equal(store1.getAlertById(autoEscAlert.id)?.familyNotified, true);

    // Verify GET /:hospitalId/alerts returns triggerSource, familyNotifiedAt, familyNotifiedBy and survives SQLite reload
    store1.close();
    const store2 = new SqliteStore(dbFile);
    setStore(store2);

    const feedRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/alerts',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(feedRes.status, 200);
    const feedAlerts = (
      feedRes.json() as {
        alerts: {
          id: string;
          triggerSource?: string;
          familyNotified: boolean;
          familyNotifiedAt?: string;
          familyNotifiedBy?: string;
        }[];
      }
    ).alerts;
    const reloadedSos = feedAlerts.find((a) => a.id === sosAlert.id);
    assert.equal(reloadedSos?.triggerSource, 'manual_sos_button');
    assert.equal(reloadedSos?.familyNotified, true);
    assert.equal(reloadedSos?.familyNotifiedBy, 'Dr. Nadia Kareem (Manual)');
    assert.ok(reloadedSos?.familyNotifiedAt);

    const reloadedMissed = feedAlerts.find((a) => a.id === missedAlerts[0].id);
    assert.equal(reloadedMissed?.triggerSource, 'auto_missed_checkin');
    assert.equal(reloadedMissed?.familyNotified, true);
    assert.equal(reloadedMissed?.familyNotifiedBy, 'Twilio delivery receipt');
    assert.ok(reloadedMissed?.familyNotifiedAt);
    store2.close();
  } finally {
    globalThis.fetch = origFetch;
    env.whatsappCloudToken = prevWaToken;
    env.whatsappPhoneNumberId = prevWaPhoneId;
    env.twilioAccountSid = prevTwilioAccountSid;
    env.twilioAuthToken = prevTwilioAuthToken;
    httpServer.close();
    resetMemoryOrSqliteDb(':memory:');
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('RBAC staff admin, patient field permissions, AI notes/confirm-log, upload bridge, care chat, and AI commands', async () => {
  resetDb();
  seedDemoHospitalDataIfEmpty();
  const { app } = createApiApp({ enableScheduler: false });
  const origFetch = globalThis.fetch;
  const prevKey = env.aiInternalKey;
  env.aiInternalKey = '';

  const loginStaff = async (email: string, password?: string) => {
    const res = await injectRequest(app, {
      method: 'POST',
      url: password ? '/api/auth/staff/login' : '/api/auth/staff/demo-login',
      body: password ? { email, password } : { email },
    });
    assert.equal(res.status, 200, `login failed for ${email}: ${res.text}`);
    return (res.json() as { token: string; staff: { id: string; role: string } }).token;
  };

  try {
    const directorToken = await loginStaff('director@example.invalid');
    const physicianToken = await loginStaff('physician1@example.invalid');

    // Director can list staff; physician cannot
    const staffList = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/staff',
      headers: { Authorization: `Bearer ${directorToken}` },
    });
    assert.equal(staffList.status, 200);
    assert.equal((staffList.json() as { staff: unknown[] }).staff.length, 4);

    const forbiddenStaffList = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/staff',
      headers: { Authorization: `Bearer ${physicianToken}` },
    });
    assert.equal(forbiddenStaffList.status, 403);

    // Create a care agent
    const createAgent = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/staff',
      headers: { Authorization: `Bearer ${directorToken}` },
      body: {
        email: 'test-user-39@example.invalid',
        password: 'AgentPass2026!',
        name: 'Agent Test',
        title: 'Care Coordinator',
        department: 'Remote Monitoring',
        role: 'care_agent',
      },
    });
    assert.equal(createAgent.status, 201);
    const agent = (createAgent.json() as { staff: { id: string } }).staff;
    const agentToken = await loginStaff('test-user-39@example.invalid', 'AgentPass2026!');

    // care_agent: basic patient edit allowed, clinical edit denied
    const basicPatch = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/patients/p-101',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: { weight: 85 },
    });
    assert.equal(basicPatch.status, 200);

    const clinicalPatch = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/patients/p-101',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: { conditions: ['hypertension'] },
    });
    assert.equal(clinicalPatch.status, 403);

    // Last super admin protection + self-deactivation
    const demoteLast = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/staff/staff-0',
      headers: { Authorization: `Bearer ${directorToken}` },
      body: { role: 'physician' },
    });
    assert.equal(demoteLast.status, 409);

    const selfDeactivate = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/hospitals/h1/staff/staff-0',
      headers: { Authorization: `Bearer ${directorToken}` },
      body: { active: false },
    });
    assert.equal(selfDeactivate.status, 409);

    // Deactivate agent then login is rejected
    const deactivate = await injectRequest(app, {
      method: 'PATCH',
      url: `/api/hospitals/h1/staff/${agent.id}`,
      headers: { Authorization: `Bearer ${directorToken}` },
      body: { active: false },
    });
    assert.equal(deactivate.status, 200);

    const inactiveLogin = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/staff/login',
      body: { email: 'test-user-39@example.invalid', password: 'AgentPass2026!' },
    });
    assert.equal(inactiveLogin.status, 403);

    // Soft unlink removes a patient from the panel
    const unlink = await injectRequest(app, {
      method: 'DELETE',
      url: '/api/hospitals/h1/patients/p-103/link',
      headers: { Authorization: `Bearer ${directorToken}` },
    });
    assert.equal(unlink.status, 200);

    const patientsAfterUnlink = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/patients',
      headers: { Authorization: `Bearer ${directorToken}` },
    });
    const ids = (patientsAfterUnlink.json() as { patients: { userId: string }[] }).patients.map(
      (p) => p.userId
    );
    assert.equal(ids.includes('p-103'), false);

    // Patient token
    const patientLogin = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/patient/login',
      body: { email: 'patient1@example.invalid', password: 'Patient2026!' },
    });
    assert.equal(patientLogin.status, 200);
    const patientToken = (patientLogin.json() as { token: string }).token;

    // Mock the AI service: chat returns captured note + proposed reading
    globalThis.fetch = (async (url: unknown) => {
      const target = String(url);
      if (target.includes('/insights/chat')) {
        return new Response(
          JSON.stringify({
            reply: 'I saved that BP for confirmation.',
            live_ai: true,
            suggested_actions: ['Log it'],
            captured_note: {
              summary: 'Patient reported BP 150/95 after walking.',
              category: 'symptom',
              severity: 'warning',
            },
            proposed_logs: [
              {
                kind: 'reading',
                confidence: 'high',
                summary: 'BP 150/95 mmHg',
                bpSystolic: 150,
                bpDiastolic: 95,
                restingBpm: 88,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ detail: 'offline' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const onePixelPng =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';

    const chat = await injectRequest(app, {
      method: 'POST',
      url: '/api/ai/p-101/chat',
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'My BP is 150 over 95 after walking',
        locale: 'en',
        imageBase64: onePixelPng,
        imageMimeType: 'image/png',
      },
    });
    assert.equal(chat.status, 200, chat.text);
    const chatBody = chat.json() as {
      id: string;
      capturedNote?: { savedToChart?: boolean };
      proposedLogs?: { kind: string }[];
    };
    assert.equal(chatBody.capturedNote?.savedToChart, true);
    assert.equal(chatBody.proposedLogs?.[0]?.kind, 'reading');

    const notes = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/patients/p-101/notes',
      headers: { Authorization: `Bearer ${physicianToken}` },
    });
    const noteList = (notes.json() as { notes: { source?: string }[] }).notes;
    assert.ok(noteList.some((n) => n.source === 'ai_patient_chat'));

    // Confirm and log, then duplicate guard
    const confirm = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/p-101/chat/messages/${chatBody.id}/confirm-log`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { logIndex: 0 },
    });
    assert.equal(confirm.status, 200, confirm.text);

    const duplicate = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/p-101/chat/messages/${chatBody.id}/confirm-log`,
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { logIndex: 0 },
    });
    assert.equal(duplicate.status, 409);

    // Phone upload bridge
    const ticketRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/ai/p-101/chat/upload-ticket',
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(ticketRes.status, 201);
    const ticket = ticketRes.json() as { ticket: string; code: string };

    const uploadPage = await injectRequest(app, {
      method: 'GET',
      url: `/upload/${ticket.code}`,
    });
    assert.equal(uploadPage.status, 200);
    assert.ok(uploadPage.text.includes('/api/ai/photo-upload/client.js'));
    assert.equal(/onclick=/i.test(uploadPage.text), false);

    const upload = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/photo-upload/${ticket.code}`,
      body: { imageBase64: onePixelPng, mimeType: 'image/png', fileName: 'bp.png' },
    });
    assert.equal(upload.status, 201);

    const statusRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/ai/p-101/chat/upload-ticket/${ticket.ticket}`,
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal((statusRes.json() as { status: string }).status, 'ready');

    const consume = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/p-101/chat/upload-ticket/${ticket.ticket}/consume`,
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(consume.status, 200);

    const consumeAgain = await injectRequest(app, {
      method: 'POST',
      url: `/api/ai/p-101/chat/upload-ticket/${ticket.ticket}/consume`,
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(consumeAgain.status, 410);

    // Care team chat: patient -> clinician -> patient
    const patientMessage = await injectRequest(app, {
      method: 'POST',
      url: '/api/care-chat/p-101/threads/h1/messages',
      headers: { Authorization: `Bearer ${patientToken}` },
      body: { content: 'Hello doctor, I felt dizzy this morning.' },
    });
    assert.equal(patientMessage.status, 201);

    const clinicianInbox = await injectRequest(app, {
      method: 'GET',
      url: '/api/hospitals/h1/patients/p-101/care-messages',
      headers: { Authorization: `Bearer ${physicianToken}` },
    });
    assert.equal(clinicianInbox.status, 200);
    const clinicianMessages = (
      clinicianInbox.json() as { messages: { content: string; senderRole: string }[] }
    ).messages;
    assert.ok(clinicianMessages.some((m) => m.senderRole === 'patient'));

    const reply = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/patients/p-101/care-messages',
      headers: { Authorization: `Bearer ${physicianToken}` },
      body: { content: 'Please sit down and check your BP now.' },
    });
    assert.equal(reply.status, 201);

    const patientThread = await injectRequest(app, {
      method: 'GET',
      url: '/api/care-chat/p-101/threads/h1/messages',
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(patientThread.status, 200);
    const patientThreadBody = patientThread.json() as {
      messages: { senderRole: string }[];
      unreadCount: number;
    };
    assert.equal(patientThreadBody.messages.length, 2);
    assert.ok(patientThreadBody.messages.some((m) => m.senderRole === 'clinician'));

    // AI command execution: physician allowed, care_agent clinical denied
    const createAgent2 = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/staff',
      headers: { Authorization: `Bearer ${directorToken}` },
      body: {
        email: 'test-user-40@example.invalid',
        password: 'AgentPass2026!',
        name: 'Agent Two',
        title: 'Care Coordinator',
        department: 'Remote Monitoring',
        role: 'care_agent',
      },
    });
    assert.equal(createAgent2.status, 201);
    const agent2Token = await loginStaff('test-user-40@example.invalid', 'AgentPass2026!');

    const agentNote = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/commands/execute',
      headers: { Authorization: `Bearer ${agent2Token}` },
      body: {
        type: 'add_physician_note',
        params: { patientId: 'p-101', note: 'Should be denied' },
      },
    });
    assert.equal(agentNote.status, 403);

    const agentAck = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/commands/execute',
      headers: { Authorization: `Bearer ${agent2Token}` },
      body: { type: 'acknowledge_alert', params: { alertId: 'al-101' } },
    });
    assert.equal(agentAck.status, 200);

    const physicianNoteCommand = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/commands/execute',
      headers: { Authorization: `Bearer ${physicianToken}` },
      body: {
        type: 'add_physician_note',
        params: { patientId: 'p-101', note: 'AI command note.' },
      },
    });
    assert.equal(physicianNoteCommand.status, 200);

    const navigationCommand = await injectRequest(app, {
      method: 'POST',
      url: '/api/hospitals/h1/ai/commands/execute',
      headers: { Authorization: `Bearer ${physicianToken}` },
      body: { type: 'open_alerts_view', params: {} },
    });
    assert.equal(navigationCommand.status, 400);
  } finally {
    globalThis.fetch = origFetch;
    env.aiInternalKey = prevKey;
  }
});

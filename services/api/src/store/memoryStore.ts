import type {
  Alert,
  CheckInConfig,
  CheckInEvent,
  DailyPrediction,
  EmergencyContact,
  FeatureToggles,
  FoodLog,
  HealthReading,
  HospitalPatientLink,
  PhysicianNote,
  RamadanSettings,
  SleepSession,
  UserProfile,
} from '@dht/types';
import {
  defaultCheckInConfig,
  defaultFeatureToggles,
  getStore,
  resetMemoryOrSqliteDb,
  type HospitalRecord,
} from './sqliteStore';

export { defaultCheckInConfig, defaultFeatureToggles, resetMemoryOrSqliteDb };

interface MapAdapter<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  has(key: string): boolean;
  delete(key: string): boolean;
  clear(): void;
  readonly size: number;
  values(): IterableIterator<V>;
  entries(): IterableIterator<[string, V]>;
  [Symbol.iterator](): IterableIterator<[string, V]>;
}

function createMapAdapter<V>(ops: {
  get: (key: string) => V | undefined;
  set: (key: string, value: V) => void;
  clear: () => void;
  entries: () => [string, V][];
  del?: (key: string) => boolean;
}): MapAdapter<V> {
  return {
    get: ops.get,
    set: ops.set,
    has: (key) => ops.get(key) !== undefined,
    delete: (key) => (ops.del ? ops.del(key) : false),
    clear: ops.clear,
    get size() {
      return ops.entries().length;
    },
    values() {
      return ops.entries().map(([, v]) => v)[Symbol.iterator]();
    },
    entries() {
      return ops.entries()[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return ops.entries()[Symbol.iterator]();
    },
  };
}

function createArrayProxy<T>(
  readAll: () => T[],
  appendOne: (item: T) => void
): T[] {
  const snapshot = readAll();
  return new Proxy(snapshot, {
    get(target, prop, receiver) {
      if (prop === 'push') {
        return (...items: T[]) => {
          for (const item of items) {
            appendOne(item);
          }
          return target.push(...items);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * SQLite-backed compatibility facade preserving the legacy `db` object interface
 * while persisting every read/write directly to `SqliteStore`.
 */
export interface MemoryDatabase {
  profiles: MapAdapter<UserProfile>;
  readings: MapAdapter<HealthReading[]>;
  sleepSessions: MapAdapter<SleepSession[]>;
  foodLogs: MapAdapter<FoodLog[]>;
  predictions: MapAdapter<DailyPrediction[]>;
  alerts: MapAdapter<Alert[]>;
  featureToggles: MapAdapter<FeatureToggles>;
  checkInConfigs: MapAdapter<CheckInConfig>;
  checkInEvents: MapAdapter<CheckInEvent[]>;
  ramadanSettings: MapAdapter<RamadanSettings>;
  hospitals: MapAdapter<HospitalRecord>;
  hospitalLinks: HospitalPatientLink[];
  physicianNotes: PhysicianNote[];
  externalNutritionApps: MapAdapter<string>;
}

export const db: MemoryDatabase = {
  profiles: createMapAdapter<UserProfile>({
    get: (id) => getStore().getProfile(id),
    set: (id, profile) => {
      getStore().saveProfile({ ...profile, id });
    },
    del: (id) => getStore().deleteProfile(id),
    clear: () => getStore().clearProfiles(),
    entries: () => getStore().listProfiles().map((p) => [p.id, p]),
  }),

  readings: createMapAdapter<HealthReading[]>({
    get: (userId) => {
      const items = getStore().listReadings(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replaceReadingsForUser(userId, list),
    clear: () => getStore().clearReadings(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listReadings(p.id)] as [string, HealthReading[]])
        .filter(([, list]) => list.length > 0),
  }),

  sleepSessions: createMapAdapter<SleepSession[]>({
    get: (userId) => {
      const items = getStore().listSleepSessions(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replaceSleepSessionsForUser(userId, list),
    clear: () => getStore().clearSleepSessions(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listSleepSessions(p.id)] as [string, SleepSession[]])
        .filter(([, list]) => list.length > 0),
  }),

  foodLogs: createMapAdapter<FoodLog[]>({
    get: (userId) => {
      const items = getStore().listFoodLogs(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replaceFoodLogsForUser(userId, list),
    clear: () => getStore().clearFoodLogs(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listFoodLogs(p.id)] as [string, FoodLog[]])
        .filter(([, list]) => list.length > 0),
  }),

  predictions: createMapAdapter<DailyPrediction[]>({
    get: (userId) => {
      const items = getStore().listPredictions(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replacePredictionsForUser(userId, list),
    clear: () => getStore().clearPredictions(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listPredictions(p.id)] as [string, DailyPrediction[]])
        .filter(([, list]) => list.length > 0),
  }),

  alerts: createMapAdapter<Alert[]>({
    get: (userId) => {
      const items = getStore().listAlerts(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replaceAlertsForUser(userId, list),
    clear: () => getStore().clearAlerts(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listAlerts(p.id)] as [string, Alert[]])
        .filter(([, list]) => list.length > 0),
  }),

  featureToggles: createMapAdapter<FeatureToggles>({
    get: (userId) => getStore().getFeatureToggles(userId),
    set: (userId, value) => {
      getStore().saveFeatureToggles({ ...value, userId });
    },
    clear: () => getStore().clearFeatureToggles(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => {
          const f = getStore().getFeatureToggles(p.id);
          return f ? ([p.id, f] as [string, FeatureToggles]) : null;
        })
        .filter((x): x is [string, FeatureToggles] => x !== null),
  }),

  checkInConfigs: createMapAdapter<CheckInConfig>({
    get: (userId) => getStore().getCheckInConfig(userId),
    set: (userId, value) => {
      getStore().saveCheckInConfig({ ...value, userId });
    },
    clear: () => getStore().clearCheckInConfigs(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => {
          const c = getStore().getCheckInConfig(p.id);
          return c ? ([p.id, c] as [string, CheckInConfig]) : null;
        })
        .filter((x): x is [string, CheckInConfig] => x !== null),
  }),

  checkInEvents: createMapAdapter<CheckInEvent[]>({
    get: (userId) => {
      const items = getStore().listCheckInEvents(userId);
      return items.length > 0 ? items : undefined;
    },
    set: (userId, list) => getStore().replaceCheckInEventsForUser(userId, list),
    clear: () => getStore().clearCheckInEvents(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => [p.id, getStore().listCheckInEvents(p.id)] as [string, CheckInEvent[]])
        .filter(([, list]) => list.length > 0),
  }),

  ramadanSettings: createMapAdapter<RamadanSettings>({
    get: (userId) => getStore().getRamadanSettings(userId),
    set: (userId, value) => {
      getStore().saveRamadanSettings({ ...value, userId });
    },
    clear: () => getStore().clearRamadanSettings(),
    entries: () =>
      getStore()
        .listProfiles()
        .map((p) => {
          const r = getStore().getRamadanSettings(p.id);
          return r ? ([p.id, r] as [string, RamadanSettings]) : null;
        })
        .filter((x): x is [string, RamadanSettings] => x !== null),
  }),

  hospitals: createMapAdapter<HospitalRecord>({
    get: (id) => getStore().getHospital(id),
    set: (id, h) => {
      getStore().saveHospital({ ...h, id });
    },
    del: (id) => getStore().deleteHospital(id),
    clear: () => getStore().clearHospitals(),
    entries: () => getStore().listHospitals().map((h) => [h.id, h]),
  }),

  get hospitalLinks(): HospitalPatientLink[] {
    return createArrayProxy(
      () => getStore().listAllHospitalLinks(),
      (link) => getStore().linkHospitalPatient(link)
    );
  },
  set hospitalLinks(links: HospitalPatientLink[]) {
    getStore().setHospitalLinks(links);
  },

  get physicianNotes(): PhysicianNote[] {
    return createArrayProxy(
      () => getStore().listAllPhysicianNotes(),
      (note) => getStore().addPhysicianNote(note)
    );
  },
  set physicianNotes(notes: PhysicianNote[]) {
    getStore().setPhysicianNotes(notes);
  },

  externalNutritionApps: createMapAdapter<string>({
    get: (userId) => getStore().getExternalNutritionApp(userId),
    set: (userId, appName) => getStore().setExternalNutritionApp(userId, appName),
    del: (userId) => getStore().deleteExternalNutritionApp(userId),
    clear: () => getStore().clearExternalNutritionApps(),
    entries: () => getStore().listAllExternalNutritionApps(),
  }),
};

export function getOrInitFeatures(userId: string): FeatureToggles {
  return getStore().getOrInitFeatures(userId);
}

export function getOrInitCheckInConfig(userId: string): CheckInConfig {
  return getStore().getOrInitCheckInConfig(userId);
}

export function getContactsForUser(userId: string): EmergencyContact[] {
  return getStore().getContactsForUser(userId);
}

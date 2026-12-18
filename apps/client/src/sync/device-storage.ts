import * as SecureStore from "expo-secure-store";
import { deleteDatabaseAsync, openDatabaseAsync } from "expo-sqlite";
import { fetchPictureFile } from "./fetch-picture-file";
import { HouseholdDatabase } from "./household-database";
import type {
  HouseholdStore,
  KeptPictures,
  KeptSpaces,
  UnsentChanges,
  UnsentPictures,
} from "./household-sync";
import { PictureFiles } from "./picture-files";

/** What a device keeps of its member's household between launches. */
export type DeviceStorage = {
  unsent?: UnsentChanges;
  store?: HouseholdStore;
  keptSpaces?: KeptSpaces;
  unsentPictures?: UnsentPictures;
  keptPictures?: KeptPictures;
};

const databases = new Map<string, HouseholdDatabase>();
const pictureFiles = new WeakMap<HouseholdDatabase, PictureFiles>();

const endedSessionOfEarlierVersions = "unsent-changes-of-ended-session";
const householdCopyOf = "household-copy-of";

function fileOf(memberId: string): string {
  return `household-${memberId}.db`;
}

function databaseOf(memberId: string): HouseholdDatabase {
  const earlier = databases.get(memberId);
  if (earlier && !earlier.closed) return earlier;
  const file = fileOf(memberId);
  const database = new HouseholdDatabase(
    (earlier?.closed ?? Promise.resolve()).then(() => openDatabaseAsync(file)),
    () => deleteDatabaseAsync(file),
  );
  databases.set(memberId, database);
  return database;
}

/** On the iPad, a SQLite database of the member's own: a copy of what the household sends, the ink
 *  and the pictures of the pages it keeps, and the member's unsent changes and pictures. */
export function deviceStorageOf(memberId: string): DeviceStorage {
  const database = databaseOf(memberId);
  return {
    unsent: database.unsent,
    store: database,
    unsentPictures: database.unsentPictures,
    keptPictures: pictureFilesOf(memberId),
  };
}

/** The files of the pictures the iPad keeps for the member, which pages show. */
export function pictureFilesOf(memberId: string): PictureFiles {
  const database = databaseOf(memberId);
  const kept = pictureFiles.get(database) ?? new PictureFiles(database, fetchPictureFile);
  pictureFiles.set(database, kept);
  return kept;
}

/** Deletes everything the iPad keeps for the member, as when they sign out. */
export async function forgetDeviceStorage(memberId: string): Promise<void> {
  await stopHoldingCopyOf(memberId);
  const database = databases.get(memberId);
  if (database && !database.closed) return database.forget();
  await database?.closed;
  await deleteDatabaseAsync(fileOf(memberId)).catch(() => undefined);
}

/** Forgets what the iPad keeps for a member whose session the household ended, except their unsent
 *  changes, which it sends once they sign in again, whoever signs in meanwhile. */
export async function forgetEndedSession(memberId: string): Promise<void> {
  await stopHoldingCopyOf(memberId);
  await databaseOf(memberId).keepOnlyUnsent();
}

/** Forgets what the iPad keeps for anyone but the member who just signed in, except each member's
 *  unsent changes, which the iPad sends once that member signs in again. */
export async function forgetOtherMembers(memberId: string): Promise<void> {
  await SecureStore.deleteItemAsync(endedSessionOfEarlierVersions);
  const held = await SecureStore.getItemAsync(householdCopyOf);
  if (held === memberId) return;
  if (held !== null) await databaseOf(held).keepOnlyUnsent();
  await SecureStore.setItemAsync(householdCopyOf, memberId);
}

async function stopHoldingCopyOf(memberId: string): Promise<void> {
  if ((await SecureStore.getItemAsync(householdCopyOf)) === memberId) {
    await SecureStore.deleteItemAsync(householdCopyOf);
  }
}

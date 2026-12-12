import { Capacitor } from "@capacitor/core";
import { createIndexedDbPortalData } from "./indexedDbPortalData.js";
import { createSqlitePortalData } from "./sqlitePortalData.js";

export function selectLocalPortalData() {
  if (Capacitor.isNativePlatform()) return createSqlitePortalData();
  return createIndexedDbPortalData();
}

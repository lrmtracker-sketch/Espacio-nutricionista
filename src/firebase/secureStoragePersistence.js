import { Capacitor } from "@capacitor/core";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";

export function createSecureStoragePersistence({
  storage = SecureStorage,
  isNativePlatform = () => Capacitor.isNativePlatform()
} = {}) {
  return class SecureStoragePersistence {
    static type = "LOCAL";

    constructor() {
      this.type = "LOCAL";
      this._shouldAllowMigration = true;
      this.listeners = new Map();
    }

    notify(key, value) {
      for (const listener of this.listeners.get(key) || []) listener(value);
    }

    async _isAvailable() {
      return isNativePlatform();
    }

    async _set(key, value) {
      await storage.set(key, value, false);
      this.notify(key, value);
    }

    async _get(key) {
      return storage.get(key, false);
    }

    async _remove(key) {
      await storage.remove(key);
      this.notify(key, null);
    }

    _addListener(key, listener) {
      const keyListeners = this.listeners.get(key) || new Set();
      keyListeners.add(listener);
      this.listeners.set(key, keyListeners);
    }

    _removeListener(key, listener) {
      const keyListeners = this.listeners.get(key);
      if (!keyListeners) return;
      keyListeners.delete(listener);
      if (keyListeners.size === 0) this.listeners.delete(key);
    }
  };
}

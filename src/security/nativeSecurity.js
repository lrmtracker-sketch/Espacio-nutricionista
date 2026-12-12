import { Capacitor } from "@capacitor/core";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";

const PIN_KEY = "espacio-app-pin";

function promptForPin(mode) {
  const dialog = document.getElementById("securityDialog");
  const form = document.getElementById("securityForm");
  const input = document.getElementById("securityPin");
  const title = document.getElementById("securityDialogTitle");
  if (!dialog || !form || !input || !title) {
    throw new Error("No se pudo mostrar la protección de la aplicación.");
  }

  title.textContent = mode === "create"
    ? "Crea un PIN para proteger los datos"
    : "Introduce tu PIN";
  input.value = "";
  dialog.showModal();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      form.removeEventListener("submit", onSubmit);
      dialog.removeEventListener("cancel", onCancel);
    };
    const onSubmit = event => {
      event.preventDefault();
      const pin = input.value.trim();
      if (!/^\d{4,6}$/.test(pin)) {
        input.setCustomValidity("Introduce un PIN de 4 a 6 dígitos.");
        input.reportValidity();
        return;
      }
      cleanup();
      dialog.close();
      resolve(pin);
    };
    const onCancel = event => {
      event.preventDefault();
      cleanup();
      dialog.close();
      reject(new Error("La protección de la aplicación fue cancelada."));
    };
    form.addEventListener("submit", onSubmit);
    dialog.addEventListener("cancel", onCancel);
  });
}

export async function unlockApp() {
  if (!Capacitor.isNativePlatform()) return;

  const biometry = await BiometricAuth.checkBiometry();
  if (biometry.isAvailable) {
    await BiometricAuth.authenticate({
      reason: "Accede a tus datos clínicos"
    });
    return;
  }

  const storedPin = await SecureStorage.get(PIN_KEY);
  if (storedPin == null) {
    const newPin = await promptForPin("create");
    await SecureStorage.set(PIN_KEY, newPin);
    return;
  }
  const enteredPin = await promptForPin("verify");
  if (enteredPin !== String(storedPin)) {
    throw new Error("El PIN introducido no es correcto.");
  }
}

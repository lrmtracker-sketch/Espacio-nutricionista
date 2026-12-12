export function createSignIn({
  auth,
  signInWithEmailAndPassword,
  isNativePlatform,
  authenticateNative,
  scheduleNativeSync,
  requestNativeSync,
  signOutNative
}) {
  return async function signIn(email, password) {
    if (!auth) throw new Error("Firebase Authentication no está configurado.");

    const credentials = await signInWithEmailAndPassword(auth, email, password);
    if (!isNativePlatform()) {
      return { user: credentials.user, backgroundSyncError: null };
    }

    try {
      await authenticateNative(email, password);
      await scheduleNativeSync();
      await requestNativeSync();
      return { user: credentials.user, backgroundSyncError: null };
    } catch (error) {
      let backgroundSyncError = error;
      try {
        await signOutNative();
      } catch (cleanupError) {
        backgroundSyncError = new AggregateError(
          [error, cleanupError],
          "No se pudo preparar la autenticación nativa para sincronizar."
        );
      }
      return { user: credentials.user, backgroundSyncError };
    }
  };
}

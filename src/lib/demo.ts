/**
 * Acceso a la demo. Solo para código de servidor: `DEMO_EMAIL` y `DEMO_PASSWORD`
 * no llevan `NEXT_PUBLIC_` y no deben llegar al navegador ni a los logs.
 */

/** Único mensaje de error de la demo: no dice la causa ni incluye credenciales. */
export const MENSAJE_ERROR_DEMO = "No se pudo entrar en la demo. Inténtalo más tarde.";

export type CredencialesDemo = { email: string; password: string };

/**
 * Credenciales del usuario demo, leídas del entorno en cada llamada.
 * Devuelve null si falta alguna o está en blanco. La contraseña no se recorta.
 */
export function credencialesDemo(): CredencialesDemo | null {
  const email = process.env.DEMO_EMAIL?.trim();
  const password = process.env.DEMO_PASSWORD;
  if (!email || !password?.trim()) return null;
  return { email, password };
}

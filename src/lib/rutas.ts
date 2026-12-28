/** Página a la que se envía al usuario tras iniciar sesión. */
export const RUTA_INICIO = "/panel";

/** Página de inicio de sesión. */
export const RUTA_LOGIN = "/login";

/** Única ruta accesible sin sesión: `/login`. */
export function esRutaPublica(pathname: string): boolean {
  return pathname === RUTA_LOGIN || pathname === `${RUTA_LOGIN}/`;
}

// Caracteres de control o barra invertida: los navegadores pueden
// interpretar "/\malo.com" como "//malo.com".
const CARACTERES_PELIGROSOS = /[\u0000-\u001f\u007f\\]/;

/**
 * Devuelve `siguiente` solo si es una ruta interna segura (empieza por "/",
 * no por "//" y sin barras invertidas ni caracteres de control), para evitar
 * redirecciones abiertas. En cualquier otro caso devuelve `/panel`.
 */
export function destinoSeguro(siguiente: string | null | undefined): string {
  if (typeof siguiente !== "string") return RUTA_INICIO;
  if (!siguiente.startsWith("/") || siguiente.startsWith("//")) return RUTA_INICIO;
  if (CARACTERES_PELIGROSOS.test(siguiente)) return RUTA_INICIO;
  return siguiente;
}

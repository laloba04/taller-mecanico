"use server";

import { redirect } from "next/navigation";
import { erroresPorCampo, esquemaLogin, mensajeErrorAuth } from "@/lib/auth";
import { MENSAJE_ERROR_DEMO, credencialesDemo } from "@/lib/demo";
import { textoDe } from "@/lib/formularios";
import { RUTA_INICIO, destinoSeguro } from "@/lib/rutas";
import { crearClienteServidor } from "@/lib/supabase/server";

export type EstadoFormularioAuth = {
  error?: string;
  errores?: Record<string, string>;
  /** Email introducido, para no obligar a reescribirlo tras un error. */
  email?: string;
};

/** Estado del botón de la demo: solo un mensaje fijo, nunca las credenciales. */
export type EstadoDemo = { error?: string };

export async function iniciarSesion(
  _estadoPrevio: EstadoFormularioAuth,
  formData: FormData,
): Promise<EstadoFormularioAuth> {
  const email = textoDe(formData, "email") ?? "";
  const resultado = esquemaLogin.safeParse({
    email,
    password: textoDe(formData, "password"),
  });
  if (!resultado.success) {
    return { errores: erroresPorCampo(resultado.error), email };
  }

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword(resultado.data);
  if (error) {
    return { error: mensajeErrorAuth(error), email };
  }

  redirect(destinoSeguro(textoDe(formData, "siguiente")));
}

/**
 * Entra con el usuario demo. Las credenciales se leen en el servidor y no salen
 * de él: ni en el estado devuelto ni en los logs (por eso el fallo no se registra).
 * Ignora lo que envíe el navegador, así que no hay entrada que validar con Zod (D09).
 */
export async function entrarEnDemo(): Promise<EstadoDemo> {
  const credenciales = credencialesDemo();
  if (!credenciales) return { error: MENSAJE_ERROR_DEMO };

  try {
    const supabase = await crearClienteServidor();
    const { error } = await supabase.auth.signInWithPassword(credenciales);
    if (error) return { error: MENSAJE_ERROR_DEMO };
  } catch {
    return { error: MENSAJE_ERROR_DEMO };
  }

  // Fuera del try: `redirect` funciona lanzando una excepción.
  redirect(RUTA_INICIO);
}

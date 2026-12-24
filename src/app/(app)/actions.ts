"use server";

import { redirect } from "next/navigation";
import { RUTA_LOGIN } from "@/lib/rutas";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * Cierra la sesión de este navegador.
 * Usa `scope: "local"` porque Supabase cierra por defecto todas las sesiones de la cuenta
 * (`"global"`): con el usuario demo compartido, un visitante cerraría la sesión de los demás.
 * No recibe datos del formulario, así que no hay entrada que validar con Zod (D09)
 * y no consulta tablas: solo llama a Supabase Auth.
 */
export async function cerrarSesion(): Promise<void> {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut({ scope: "local" });
  redirect(RUTA_LOGIN);
}

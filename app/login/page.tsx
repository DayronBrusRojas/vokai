import { BookOpen } from "lucide-react";
import { redirect } from "next/navigation";
import { currentOwner } from "../../src/http/session";
import styles from "./login.module.css";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await currentOwner()) redirect("/aprender");
  const { error } = await searchParams;
  return (
    <main className={styles.page}>
      <form method="post" action="/api/session" className={styles.card}>
        <div className={styles.brand}>
          <BookOpen aria-hidden="true" size={27} />
          Vokai
        </div>
        <h1>Inicia sesión</h1>
        <label>
          Correo electrónico
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        </label>
        <label>
          Contraseña
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
          />
        </label>
        {error && (
          <p role="alert" className="alert">
            {error === "espera"
              ? "Demasiados intentos. Espera un minuto."
              : "Revisa tu correo y contraseña."}
          </p>
        )}
        <button className="primary" type="submit">
          Entrar a mi biblioteca
        </button>
      </form>
    </main>
  );
}

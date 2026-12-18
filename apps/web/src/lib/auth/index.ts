/**
 * Better Auth sur Neon (tables `user`, `session`, `account`, `verification`).
 * E-mail + mot de passe toujours actif ; Google OAuth si les identifiants
 * `GOOGLE_OAUTH_CLIENT_ID/SECRET` sont renseignés.
 */
import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getDb, schema } from "@/lib/db";
import { authEnv } from "@/lib/env";
import { isEmailAllowed } from "./allowlist";

const NOT_ALLOWED_MESSAGE = "Accès réservé aux comptes autorisés.";

function createAuth() {
  const env = authEnv();
  const db = getDb();
  const google =
    env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET
      ? { clientId: env.GOOGLE_OAUTH_CLIENT_ID, clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET }
      : undefined;

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    socialProviders: google ? { google } : {},
    user: {
      // Bloque création de compte, liaison OAuth et connexion OAuth si l'e-mail n'est pas autorisé.
      validateUserInfo: async ({ user }) => {
        const email = typeof user.email === "string" ? user.email : undefined;
        if (!isEmailAllowed(email, env.ALLOWED_EMAILS)) {
          return { error: "EMAIL_NOT_ALLOWED", errorDescription: NOT_ALLOWED_MESSAGE };
        }
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Couvre aussi la connexion e-mail/mot de passe d'un compte déjà en base.
          before: async (session) => {
            const [u] = await db
              .select({ email: schema.user.email })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId))
              .limit(1);
            if (!u || !isEmailAllowed(u.email, env.ALLOWED_EMAILS)) {
              throw APIError.from("FORBIDDEN", {
                code: "EMAIL_NOT_ALLOWED",
                message: NOT_ALLOWED_MESSAGE,
              });
            }
          },
        },
      },
    },
    // nextCookies doit rester le dernier plugin (cookies posés depuis les Server Actions).
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** Instance créée à la demande : le build ne requiert pas les secrets. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

/** Session courante (Server Components, Route Handlers), ou `null`. */
export async function getSession() {
  // headers() d'abord : marque la route comme dynamique avant toute lecture de secret.
  const requestHeaders = await headers();
  // Puis connection() : sans elle, un préchargement partiel peut évaluer la suite pendant le
  // prérendu, et Next coupe alors la requête base de Better Auth (HANGING_PROMISE_REJECTION).
  await connection();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (session && !isEmailAllowed(session.user.email, authEnv().ALLOWED_EMAILS)) {
    return null;
  }
  return session;
}

/** Utilisateur courant, ou exception `UnauthorizedError`. */
export async function requireUser() {
  const session = await getSession();
  if (!session) throw new UnauthorizedError();
  return session.user;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Authentification requise");
    this.name = "UnauthorizedError";
  }
}

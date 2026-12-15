/** Lectures partagées par le shell et les pages, dédupliquées pour une même requête. */
import "server-only";
import { cache } from "react";
import { getSession } from "@/lib/auth";
import { listCourses } from "@/lib/courses";

/** Session courante : lue une seule fois par requête (avatar, barre latérale, page). */
export const getShellSession = cache(getSession);

/** Cours de l'utilisateur, du plus récent au plus ancien (barre latérale, accueil, Mes cours). */
export const getShellCourses = cache(listCourses);

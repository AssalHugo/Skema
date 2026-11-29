Tâches Trigger.dev :

| Fichier | Tâche(s) | Rôle |
|---|---|---|
| `ingest-course.ts` | `ingest-course` | À l'upload : diaporama → PDF, chapitres et lots de pages (gcp-worker), table `chapters` |
| `ingest-chapter.ts` | `ingest-chapter`, `extract-batch-figures` | À la demande : lots sur R2, schémas (Gemini Vision + `/crop-bboxes`), concepts, fan-out des moteurs |
| `generate-episode.ts` | `generate-episode` | Moteur 2 : script Gemini annoté, voix-off (gcp-worker `/tts`), MP3 sur R2, `storyboard_json` |
| `curate-youtube.ts` | `curate-youtube`, `refresh-youtube-channels`, `youtube-maintenance` (planifiée, 04:00 UTC) | Moteur 1 : candidats du cache YouTube (search.list en dernier recours), analyse vidéo agentique, extrait + quiz ; rafraîchissement quotidien des chaînes, purge à 30 jours, revérification des vidéos |

Files : `gemini-vision` (4 lots en parallèle), `ingest-chapter` (2), `ingest-course` (5), `generate-episode` (5), `curate-youtube` (3), `youtube-refresh` (1).
Les erreurs définitives du worker (PDF corrompu ou protégé : HTTP 4xx) arrêtent la tâche sans nouvel essai.

Lancement local : `pnpm dlx trigger.dev@4.8.8 dev` depuis `apps/web` (lit `.env.local`).

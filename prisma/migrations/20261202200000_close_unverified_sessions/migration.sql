-- Aucune session ne doit exister pour une adresse non vérifiée. Celles ouvertes avant que la
-- vérification par code ne soit exigée sont fermées : à la prochaine connexion, un code envoyé
-- par email vérifiera l'adresse (`src/auth/sign-in-code/`). Leurs abonnements push disparaissent
-- avec elles (suppression en cascade).
DELETE FROM "session"
WHERE "userId" IN (SELECT "id" FROM "user" WHERE "emailVerified" = false);

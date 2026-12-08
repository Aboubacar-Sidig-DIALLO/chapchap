/** Origine autorisée du front, pour le CORS HTTP comme WebSocket. */
export const CLIENT_ORIGIN =
  process.env.CLIENT_ORIGIN ?? 'http://localhost:3000';

/**
 * Réglage `trust proxy` d'Express : combien de proxys de confiance séparent
 * le serveur d'Internet. Express en déduit l'IP réelle du client (`req.ip`)
 * à partir de `X-Forwarded-For`, base de toutes les limites par IP.
 *
 * - absent, `0` ou `false` : aucun proxy, l'IP est celle de la connexion ;
 * - un entier `n` : `n` proxys devant le serveur (1 sur Render, Railway, Fly…) ;
 * - sinon, une liste d'adresses ou de plages (`loopback`, `10.0.0.0/8`…).
 *
 * `true` est refusé : il ferait confiance à tout `X-Forwarded-For`, qu'un
 * client peut forger pour se choisir une IP et échapper aux limites.
 */
export const TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY);

function parseTrustProxy(raw: string | undefined): number | string {
  const value = raw?.trim() ?? '';
  if (value === '' || value === 'false') return 0;
  if (/^\d+$/.test(value)) return Number(value);
  if (value === 'true') {
    throw new Error(
      'TRUST_PROXY="true" est refusé : indiquez le nombre de proxys (ex. 1).',
    );
  }
  return value;
}

# Content Security Policy (CSP)

La CSP est un en-tête HTTP qui indique au navigateur quelles sources de contenu sont autorisées. C'est la **seule protection fiable contre le vol de secrets JS** (comme le PAT stocké en `sessionStorage`) en cas d'attaque XSS, car même si un script malveillant est injecté, la CSP peut empêcher l'exfiltration des données.

---

## En-tête recommandé pour ce projet

```
Content-Security-Policy:
  default-src 'none';
  script-src  'self' https://cdn.tailwindcss.com https://esm.sh;
  script-src-elem 'self' https://cdn.tailwindcss.com https://esm.sh;
  style-src   'self' 'unsafe-inline' https://cdn.tailwindcss.com;
  connect-src 'self'
              https://api.github.com
              https://models.github.ai
              https://esm.sh;
  img-src     'self' data: https://avatars.githubusercontent.com;
  font-src    'self' data:;
  frame-src   'self' blob:;
  worker-src  blob:;
  object-src  'none';
  base-uri    'self';
  form-action 'self';
  frame-ancestors 'none';
  upgrade-insecure-requests;
```

---

## Explication directive par directive

| Directive | Valeur | Raison |
|---|---|---|
| `default-src` | `'none'` | Tout est refusé par défaut — seules les directives explicites ouvrent des droits. |
| `script-src` | `'self'` + CDNs | Autorise les scripts de l'app, Tailwind CDN et esm.sh (utilisé dans l'iframe de preview). |
| `style-src` | `'self' 'unsafe-inline'` | `'unsafe-inline'` est requis pour Tailwind CDN qui injecte des styles. À remplacer par un nonce si possible. |
| `connect-src` | GitHub APIs + esm.sh | Restreint les destinations des `fetch()` — empêche l'exfiltration du PAT vers un serveur tiers. |
| `img-src` | `'self' data: avatars.githubusercontent.com` | Autorise les avatars GitHub et les data URIs. |
| `frame-src` | `'self' blob:` | Requis pour l'iframe de live preview (src = `blob:` URL). |
| `worker-src` | `blob:` | esbuild-wasm tourne dans un Web Worker avec une blob URL. |
| `object-src` | `'none'` | Bloque Flash et autres plugins — vecteurs XSS classiques. |
| `base-uri` | `'self'` | Empêche une injection de `<base href>` qui redirigerait toutes les URLs. |
| `form-action` | `'self'` | Empêche un formulaire injecté d'envoyer des données vers l'extérieur. |
| `frame-ancestors` | `'none'` | Empêche le clickjacking (équivalent de `X-Frame-Options: DENY`). |
| `upgrade-insecure-requests` | — | Force le rechargement des sous-ressources HTTP en HTTPS. |

---

## Implémentation selon le serveur

### Vite (dev) — `vite.config.ts`

```ts
export default defineConfig({
  server: {
    headers: {
      'Content-Security-Policy': [
        "default-src 'none'",
        "script-src 'self' https://cdn.tailwindcss.com https://esm.sh",
        "script-src-elem 'self' https://cdn.tailwindcss.com https://esm.sh",
        "style-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com",
        "connect-src 'self' https://api.github.com https://models.github.ai https://esm.sh",
        "img-src 'self' data: https://avatars.githubusercontent.com",
        "font-src 'self' data:",
        "frame-src 'self' blob:",
        "worker-src blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "upgrade-insecure-requests",
      ].join('; '),
    },
  },
})
```

### Nginx

```nginx
add_header Content-Security-Policy "
  default-src 'none';
  script-src 'self' https://cdn.tailwindcss.com https://esm.sh;
  style-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com;
  connect-src 'self' https://api.github.com https://models.github.ai https://esm.sh;
  img-src 'self' data: https://avatars.githubusercontent.com;
  font-src 'self' data:;
  frame-src 'self' blob:;
  worker-src blob:;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';
  upgrade-insecure-requests;
" always;
```

### Express / Node.js

```ts
import helmet from 'helmet'

app.use(helmet.contentSecurityPolicy({
  directives: {
    defaultSrc:      ["'none'"],
    scriptSrc:       ["'self'", "https://cdn.tailwindcss.com", "https://esm.sh"],
    styleSrc:        ["'self'", "'unsafe-inline'", "https://cdn.tailwindcss.com"],
    connectSrc:      ["'self'", "https://api.github.com", "https://models.github.ai", "https://esm.sh"],
    imgSrc:          ["'self'", "data:", "https://avatars.githubusercontent.com"],
    fontSrc:         ["'self'", "data:"],
    frameSrc:        ["'self'", "blob:"],
    workerSrc:       ["blob:"],
    objectSrc:       ["'none'"],
    baseUri:         ["'self'"],
    formAction:      ["'self'"],
    frameAncestors:  ["'none'"],
    upgradeInsecureRequests: [],
  },
}))
```

---

## Aller plus loin : supprimer `'unsafe-inline'` avec un nonce

`'unsafe-inline'` affaiblit la protection des scripts. Le remplacement recommandé est un **nonce** : une valeur aléatoire générée par le serveur à chaque requête, ajoutée à chaque `<script>` et `<style>` inline.

```ts
// Côté serveur — génération du nonce
import crypto from 'crypto'
const nonce = crypto.randomBytes(16).toString('base64')

// En-tête
`script-src 'self' 'nonce-${nonce}'`

// Dans le HTML
`<script nonce="${nonce}">...</script>`
```

> Le nonce doit être **regénéré à chaque requête** et ne jamais apparaître dans des logs publics.

---

## En-têtes de sécurité complémentaires

Ces en-têtes renforcent la CSP et s'ajoutent systématiquement :

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(), microphone=()
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
```

---

## Tester la CSP

- **[CSP Evaluator](https://csp-evaluator.withgoogle.com/)** (Google) — analyse statique de la politique
- **[Observatory](https://observatory.mozilla.org/)** (Mozilla) — audit complet des en-têtes de sécurité
- Onglet **Réseau** des DevTools → colonne `Content-Security-Policy` sur la réponse HTML
- Console du navigateur — toute violation CSP y apparaît en rouge

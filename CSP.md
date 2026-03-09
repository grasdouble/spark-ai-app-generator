# Content Security Policy (CSP)

La CSP est un en-tête HTTP qui indique au navigateur quelles sources de contenu sont autorisées. C'est la **seule protection fiable contre le vol de secrets JS** (comme le PAT stocké en `sessionStorage`) en cas d'attaque XSS, car même si un script malveillant est injecté, la CSP peut empêcher l'exfiltration des données.

---

## En-tête recommandé pour ce projet

```
Content-Security-Policy:
  default-src 'none';
  script-src  'self' 'wasm-unsafe-eval' 'unsafe-eval';
  style-src   'self' 'unsafe-inline';
  connect-src 'self'
              https://api.github.com
              https://models.github.ai;
  img-src     'self' data: https://avatars.githubusercontent.com;
  font-src    'self' data:;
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
| `script-src` | `'self' 'wasm-unsafe-eval' 'unsafe-eval'` | `'wasm-unsafe-eval'` : requis par esbuild-wasm. `'unsafe-eval'` : requis par `new Function()` utilisé pour exécuter le code compilé de l'utilisateur directement dans le contexte React de l'app (plus d'iframe). |
| `style-src` | `'self' 'unsafe-inline'` | `'unsafe-inline'` est requis pour l'injection de CSS personnalisé de l'utilisateur via `<style>` dans le `<head>`. |
| `connect-src` | GitHub APIs | Restreint les destinations des `fetch()` — empêche l'exfiltration du PAT vers un serveur tiers. |
| `img-src` | `'self' data: avatars.githubusercontent.com` | Autorise les avatars GitHub et les data URIs. |
| `worker-src` | `blob:` | esbuild-wasm tourne dans un Web Worker avec une blob URL. |
| `object-src` | `'none'` | Bloque Flash et autres plugins — vecteurs XSS classiques. |
| `base-uri` | `'self'` | Empêche une injection de `<base href>` qui redirigerait toutes les URLs. |
| `form-action` | `'self'` | Empêche un formulaire injecté d'envoyer des données vers l'extérieur. |
| `frame-ancestors` | `'none'` | Empêche le clickjacking (équivalent de `X-Frame-Options: DENY`). |
| `upgrade-insecure-requests` | — | Force le rechargement des sous-ressources HTTP en HTTPS. |

> **Note sur `'unsafe-eval'`** : Le preview injecte le code généré par le LLM via `new Function()` pour lui fournir les composants shadcn/ui et hooks React comme variables locales, sans iframe ni réseau. C'est le compromis choisi : `'unsafe-eval'` est nécessaire, mais le code exécuté reste contenu dans le contexte de l'app (pas d'accès réseau arbitraire grâce à `connect-src`). `frame-src` et `frame-ancestors` peuvent rester à `'none'` puisque l'iframe a été supprimée.

---

## Implémentation selon le serveur

### Vite (dev) — `vite.config.ts`

```ts
export default defineConfig({
  server: {
    headers: {
      'Content-Security-Policy': [
        "default-src 'none'",
        "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "connect-src 'self' https://api.github.com https://models.github.ai",
        "img-src 'self' data: https://avatars.githubusercontent.com",
        "font-src 'self' data:",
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
  script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval';
  style-src 'self' 'unsafe-inline';
  connect-src 'self' https://api.github.com https://models.github.ai;
  img-src 'self' data: https://avatars.githubusercontent.com;
  font-src 'self' data:;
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
    scriptSrc:       ["'self'", "'wasm-unsafe-eval'", "'unsafe-eval'"],
    styleSrc:        ["'self'", "'unsafe-inline'"],
    connectSrc:      ["'self'", "https://api.github.com", "https://models.github.ai"],
    imgSrc:          ["'self'", "data:", "https://avatars.githubusercontent.com"],
    fontSrc:         ["'self'", "data:"],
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

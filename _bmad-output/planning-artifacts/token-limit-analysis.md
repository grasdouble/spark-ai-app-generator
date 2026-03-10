# Token Limit — Analyse et pistes d'amélioration

Date: 2026-03-10 (corrigé)

## Contexte

Le modèle `gpt-4.1` (et les autres modèles GitHub Models en free tier) a une limite de **8 000 tokens in** par requête. L'erreur retournée par l'API est :

```json
{
  "error": {
    "code": "tokens_limit_reached",
    "message": "Request body too large for gpt-4.1 model. Max size: 8000 tokens.",
    "details": "Request body too large for gpt-4.1 model. Max size: 8000 tokens."
  }
}
```

> **Note** : Le free tier GitHub Models impose 8 000 tokens in pour tous les modèles (Low et High tier), quelle que soit leur fenêtre de contexte native. Les grandes fenêtres (128k, 32k) ne sont disponibles qu'en paid usage / Copilot Enterprise.

---

## Ce qui est déjà en place (implémenté)

### Option C — Retry réactif
Quand une erreur `tokens_limit_reached` est reçue, les hooks (`use-generation-engine.ts`) retentent automatiquement avec un `contextLevel` dégradé :

```
full → standard → minimal → erreur user-friendly
```

- `console.warn` à chaque retry
- Message toast clair si même `minimal` échoue

### Option D — Estimation proactive
Avant chaque appel, `src/lib/token-estimator.ts` estime les tokens (`chars / 4`) et choisit le `contextLevel` de départ :

- ≤ 80% de la limite → `full`
- ≤ 100% de la limite → `standard`
- > 100% → `minimal`

Les deux options se complètent : D évite le premier échec, C rattrape les cas où l'estimation était trop optimiste.

---

## Mesures réelles du contexte envoyé (2026-03-10, corrigé)

> **Correction** : l'analyse initiale mesurait à tort `src/App.tsx` du builder (782 lignes / 33k chars).
> Le fichier envoyé au LLM est `public/spark-template-main-70614e8/src/App.tsx` — le template de départ,
> qui ne fait que **4 lignes / 61 bytes** (shell vide, le LLM le remplace entièrement).

### Fichiers envoyés selon le contextLevel

| contextLevel | Fichiers inclus | Bytes | Tokens estimés |
|---|---|---|---|
| `minimal` | (aucun) | 0 | 0 |
| `standard` | `src/App.tsx` + `src/index.css` | ~96 | ~24 |
| `full` | tous sauf `src/components/ui/` | ~28 604 | **~7 151** |

### Détail `full` — fichiers les plus lourds

| Fichier | Bytes | Tokens estimés |
|---|---|---|
| `src/styles/theme.css` | 10 422 | ~2 605 |
| `src/main.css` | 5 198 | ~1 299 |
| `tailwind.config.js` | 4 341 | ~1 085 |
| `package.json` | 3 393 | ~848 |
| `src/ErrorFallback.tsx` | 1 577 | ~394 |
| autres | ~3 673 | ~918 |
| **TOTAL** | **28 604** | **~7 151** |

### Budget token complet pour une requête `generate` (contextLevel `full`)

| Élément | Tokens estimés |
|---|---|
| System prompt (CODEGEN_RULES + JSX_RULES + PERSISTENCE_RULES + OUTPUT_FORMAT_RULES) | ~1 177 |
| Contexte `full` (template files hors ui/) | ~7 151 |
| User prompt (description courte) | ~50–200 |
| **TOTAL** | **~8 378–8 528** |
| **Limite free tier** | **8 000** |

### Conclusion

Le contexte `full` dépasse légèrement la limite de 8 000 tokens, **principalement à cause des CSS de thème** (`theme.css` + `main.css` = ~3 900 tokens). Le contexte `standard` est quasi-vide (~24 tokens) car le template `App.tsx` est un shell vide.

Avec C+D en place, le chemin réel pour `generate` est :
```
D estime ~8 400+ tokens → dépasse 80% de 8 000 (6 400)
→ essaie 'standard' : system + App.tsx vide + index.css vide = ~1 200 tokens ✅
```

→ **`generate` tourne en mode `standard` dans la plupart des cas** — ce qui est acceptable car le template `App.tsx` est quasi-vide (le LLM le remplace entièrement de toute façon).

---

## Options A et B — Analyse d'abandon

### Option A — Compresser le system prompt
~1 177 tokens → gagnerait ~500 tokens max. Insuffisant pour permettre `full` context sous 8 000 tokens. Dégraderait la qualité de génération (les règles ❌/✅ sont nécessaires).

**Décision : abandonner.**

### Option B — Réduire les fichiers de contexte envoyés
C'est exactement ce que font déjà `standard` et `minimal` dans C+D. **Déjà implémenté.**

**Décision : abandonner (doublon).**

---

## Vraies améliorations à envisager

### Amélioration 1 — Exclure les CSS de thème du contexte `full`

`src/styles/theme.css` (2 605 tokens) et `src/main.css` (1 299 tokens) sont des fichiers CSS structurels que le LLM **ne doit pas modifier**. Les inclure dans le contexte est inutile et consomme ~3 900 tokens.

**Action** : dans `template-loader.ts`, déplacer `src/styles/theme.css` et `src/main.css` vers une liste `CONTEXT_EXCLUDED_FILES` (chargés pour l'exécution mais pas injectés dans le prompt).

**Impact** : contexte `full` passerait de ~7 151 à ~3 248 tokens → bien en dessous de 8 000 même avec le system prompt. **Quick win, peu de risque.**

### Amélioration 2 — Utiliser un modèle avec fenêtre large (paid tier)

En paid usage, `gpt-4o` offre 128k tokens. Pour les utilisateurs Copilot Enterprise, configurer les `tokenLimit` en conséquence dans `public/model-configs.json`.

**Impact** : aucun changement de code, juste une mise à jour de config. À faire au moment du passage en production.

### Amélioration 3 — Extraction de sections pertinentes pour `refine`

Une fois que l'utilisateur a une app générée (App.tsx peut faire des centaines de lignes), envoyer tout le fichier pour un petit refinement est sous-optimal. On pourrait n'envoyer que les sections pertinentes.

**Impact** : complexité élevée, à envisager seulement si les améliorations 1+2 ne suffisent pas.

---

## Recommandation

1. **Amélioration 1** (exclure theme.css / main.css du contexte LLM) — quick win immédiat, zéro risque
2. **Amélioration 2** (paid tier config) — au moment du déploiement production
3. **Amélioration 3** (extraction de sections) — si besoin futur

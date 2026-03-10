# Token Limit — Analyse et pistes d'amélioration

Date: 2026-03-10

## Contexte

Le modèle `gpt-4.1` (et les autres modèles GitHub Models actuellement disponibles) a une limite de **8 000 tokens** par requête. L'erreur retournée par l'API est :

```json
{
  "error": {
    "code": "tokens_limit_reached",
    "message": "Request body too large for gpt-4.1 model. Max size: 8000 tokens.",
    "details": "Request body too large for gpt-4.1 model. Max size: 8000 tokens."
  }
}
```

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

## Le vrai problème de fond

### Mesures réelles (2026-03-10)

| Élément | Chars | Tokens estimés |
|---------|-------|----------------|
| System prompt (CODEGEN_RULES + JSX_RULES + PERSISTENCE_RULES + OUTPUT_FORMAT_RULES) | ~4 706 | ~1 177 |
| `src/App.tsx` | 33 498 | **8 375** |
| `src/index.css` | 2 557 | 640 |
| **Total contexte `standard`/`full`** | **~40 761** | **~10 192** |
| **Limite modèle** | — | **8 000** |

**`src/App.tsx` seul dépasse la limite du modèle.**

### Ce que ça signifie en pratique

Avec C+D en place, le chemin réel pour `generate` et `refine` est :

```
D estime 10 192 tokens → dépasse 80% de 8 000 (6 400)
→ D essaie 'standard'... mais standard = system + App.tsx + index.css = 10 192 tokens aussi ❌
→ D passe directement à 'minimal' : system + user prompt = ~1 300 tokens ✅
```

Résultat : **`refine` et `generate` tournent presque toujours en mode `minimal`** (aucun fichier de contexte envoyé), ce qui dégrade la qualité des générations.

---

## Options A et B — Analyse d'abandon

Ces deux options avaient été envisagées mais sont **inutiles** dans le contexte actuel.

### Option A — Compresser le system prompt
Compresser `CODEGEN_RULES` + `JSX_RULES` gagnerait ~500 tokens sur 10 192 — **< 5% de gain**, insuffisant pour passer sous la limite. Et ça dégraderait la qualité de génération (les règles verboseuses ❌/✅ sont là pour des raisons de qualité LLM).

**Décision : abandonner.**

### Option B — Réduire les fichiers de contexte envoyés
C'est exactement ce que font déjà les niveaux `standard` et `minimal` dans C+D. **Déjà implémenté.**

**Décision : abandonner (doublon).**

---

## Vraies solutions à envisager

### Solution 1 — Utiliser un modèle avec une fenêtre de contexte plus large

Le routeur de modèles (`src/lib/model-router.ts`) pourrait cibler un modèle capable de gérer 32k+ tokens pour les tâches `generate` et `refine`.

Exemples de modèles GitHub Models avec fenêtres larges :
- `Mistral-large` — contexte étendu
- `gpt-4o` — 128k tokens
- `Meta-Llama-3.1-70B-Instruct` — 128k tokens

**Impact** : zéro dégradation de qualité, solution propre. Nécessite de mettre à jour `MODEL_TOKEN_LIMITS` dans `token-estimator.ts` et potentiellement le `DEFAULT_ROUTING_TABLE` dans `model-router.ts`.

### Solution 2 — Envoyer seulement les parties pertinentes de App.tsx

Plutôt que d'envoyer `App.tsx` en entier (8 375 tokens), extraire uniquement les sections pertinentes pour la demande de refinement (ex: le composant ciblé, les hooks concernés).

**Approche possible** :
- Parser `App.tsx` en sections (imports, state, handlers, JSX)
- N'envoyer que les sections que le LLM devra modifier
- Reconstruire le fichier complet après en mergant les changements

**Impact** : complexité élevée, mais permettrait des refinements précis même sur de grands fichiers.

### Solution 3 — Scinder App.tsx en composants plus petits

`App.tsx` fait 782 lignes / 33k chars parce qu'il contient toute la logique UI. Le découper en composants (`<PromptForm>`, `<ModelSelector>`, `<GenerationView>`, etc.) réduirait la taille de chaque fichier envoyé en contexte.

**Impact** : refactoring structurel, améliore aussi la maintenabilité générale du code. À traiter comme un epic à part entière.

---

## Recommandation

Traiter dans cet ordre :

1. **Solution 1** (modèle à grande fenêtre) — quick win, peu de code, impact immédiat
2. **Solution 3** (découpage App.tsx) — gain structurel durable, traiter comme epic
3. **Solution 2** (extraction de sections) — complexe, à envisager seulement si 1+3 ne suffisent pas

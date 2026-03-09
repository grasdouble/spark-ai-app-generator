

# Améliorations à apporter pour optimiser l’usage des modèles

## Résumé

Le système fonctionne déjà, mais il utilise encore les modèles comme un **générateur universel sous un très gros prompt narratif**.

Les plus gros gains viendront de :

- prompts plus courts
- sorties structurées
- routing de modèles par tâche
- validation locale plus forte
- moins de contexte brut injecté
- séparation claire entre génération, review, réparation et suggestions

---

# 1. Refactorer la stratégie de prompting

## Problème

Les prompts contiennent énormément de règles répétées :

- syntaxe des imports
- règles JSX
- règles TypeScript
- règles de nesting
- contraintes du template

Cela entraîne :

- coût élevé
- latence plus grande
- dilution des consignes importantes

## Amélioration

Créer une couche de **prompt builders** :

- `buildSystemPrompt()`
- `buildGeneratePrompt()`
- `buildRefinePrompt()`
- `buildSuggestionPrompt()`
- `buildReviewPrompt()`

### Prompt système

Contient uniquement :

- rôle du modèle
- contrat du template
- fichiers autorisés/interdits
- imports autorisés/interdits
- format de sortie

### Prompt de tâche

Contient uniquement :

- la demande utilisateur
- le contexte minimal
- l’objectif précis

### Prompt de review

Contient uniquement :

- le code généré
- une checklist de validation

---

# 2. Remplacer la sortie Markdown par du JSON structuré

## Problème

Le système dépend d’un parsing markdown fragile.

## Solution

Demander une sortie JSON :

```json
{
  "files": [
    {
      "path": "src/App.tsx",
      "content": "..."
    },
    {
      "path": "src/index.css",
      "content": "..."
    }
  ]
}
```

### Avantages

- parsing fiable
- validation simple
- moins d’heuristiques
- meilleure compatibilité avec `response_format`

---

# 3. Séparer les responsabilités du pipeline

Pipeline recommandé :

1. Intent classification
2. Model routing
3. Prompt builder
4. Structured generation
5. Validation locale
6. Repair pass si nécessaire
7. Preview compile

---

# 4. Routing des modèles

Utiliser différents modèles selon la tâche.

### Génération initiale

- `gpt-5`
- `gpt-4.1`

### Modifications rapides

- `gpt-5-mini`
- `gpt-4.1-mini`

### Suggestions

- `gpt-5-mini`

### Review / fix

- `gpt-4.1`

---

# 5. Ajouter un Template Manifest

Au lieu d’envoyer les fichiers complets.

Exemple :

```
TEMPLATE_MANIFEST
- React + TypeScript + Vite
- Tailwind + shadcn/ui
- Persistence via useKV
- App principale : src/App.tsx
- CSS global : src/index.css
- Composants custom : src/components/
```

### Déclarer aussi

```
ALLOWED_OUTPUT_FILES
- src/App.tsx
- src/index.css
- src/components/*.tsx
```

```
FORBIDDEN_OUTPUT_FILES
- src/main.tsx
- src/main.css
- vite.config.ts
- src/components/ui/*
```

```
ALLOWED_IMPORTS
- react
- sonner
- @/components/ui/
- @/lib/utils
- @/hooks/use-local-storage
```

---

# 6. Réduire les règles répétées dans les prompts

Créer des constantes partagées :

- `CODEGEN_RULES`
- `JSX_RULES`
- `OUTPUT_FORMAT_RULES`

Et les injecter dynamiquement.

---

# 7. Ajouter une validation locale

Avant ou après génération :

Vérifier :

- fichiers autorisés
- imports autorisés
- absence d’imports interdits
- format de sortie valide
- présence de `export default` dans App.tsx

---

# 8. Améliorer callLLM()

Supporter différents modes :

- text
- json
- streaming
- review

Exemple :

```ts
callLLM({
  model,
  mode: 'json',
  task: 'generate',
  prompt
})
```

Ajouter aussi :

- retries
- backoff
- logs

---

# 9. Revoir le streaming

Le streaming est pratique pour l’UX mais fragile pour du code multi-fichiers.

Option recommandée :

- génération JSON non streamée
- affichage de progression côté UI

---

# 10. Optimiser le contexte envoyé

Introduire plusieurs niveaux :

### minimal

résumé de l’app

### standard

fichiers impactés

### full

contexte complet pour refonte

---

# 11. Améliorer les suggestions

Avant génération, créer un résumé :

```
APP_ANALYSIS
- app_type
- persistence
- filters
- settings
- charts
```

Cela améliore la pertinence des suggestions.

---

# 12. Extraire la logique hors de App.tsx

Créer :

### hooks

- `useGenerationEngine`
- `useSuggestionsEngine`
- `useTemplateFiles`

### services

- `prompt-builders.ts`
- `model-router.ts`
- `response-parser.ts`
- `output-validator.ts`

---

# 13. Validation du contrat de fichiers

Vérifier après génération :

- présence de App.tsx
- pas de modification des fichiers interdits
- pas d’imports externes

---

# 14. Améliorer le template loader

Faire produire :

- manifest
- composants disponibles
- utilitaires disponibles
- imports autorisés

---

# 15. Ajouter de l’observabilité

Tracer :

- modèle utilisé
- taille du prompt
- taille réponse
- durée
- nombre de fichiers générés

---

# 16. Définir un modèle par défaut intelligent

Exemple :

- génération : `gpt-5-mini`
- review : `gpt-4.1`
- suggestions : `gpt-5-mini`

---

# 17. Clarifier la persistance

- `useKV` pour les apps générées
- `useLocalStorage` réservé à l’outil builder

---

# 18. Utiliser des changements incrémentaux

Format recommandé :

```json
{
  "changes": [
    {
      "path": "src/App.tsx",
      "content": "..."
    }
  ]
}
```

---

# 19. Ajouter des stratégies de fallback

Si erreur :

1. retry JSON strict
2. repair pass
3. diagnostic utilisateur

---

# 20. Priorités

### Priorité 1

Sortie JSON structurée

### Priorité 2

Prompt builders

### Priorité 3

Model routing

### Priorité 4

Template manifest

### Priorité 5

Validation locale forte

---

# Architecture cible

```
UI
 └ generation engine
     ├ intent classifier
     ├ model router
     ├ prompt builder
     ├ callLLM
     ├ parse output
     ├ validate
     ├ repair
     └ merge template
```
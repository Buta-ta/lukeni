# LUKENI AGENT CONTROL GUIDE (`LUKENI_AGENT_API_KEY`)

Ce document permet à **n'importe quel agent IA** (dans Arena sur ce dépôt, ou via appel HTTP vers `https://lukeni.vercel.app/api/agent`, ou via le connecteur Supabase d'Arena) de **piloter intégralement Lukeni comme s'il était le propriétaire (Buta)** ou en tant que **joueur(s) IA autonome(s)**.

---

## 1. Les 2 façons pour un agent Arena de prendre le contrôle de Lukeni

### Mode A — Via l'API Universelle `https://lukeni.vercel.app/api/agent` (avec `LUKENI_AGENT_API_KEY`)
Authentification par header HTTP :
- `Authorization: Bearer <LUKENI_AGENT_API_KEY>` (ou `x-lukeni-agent-key: <LUKENI_AGENT_API_KEY>`)

1. **Découvrir l'état en direct de Lukeni (catégories, auteurs, enquêtes, articles) :**
   ```http
   GET https://lukeni.vercel.app/api/agent
   Authorization: Bearer <LUKENI_AGENT_API_KEY>
   ```
2. **Exécuter une action (ou une série d'actions `actions: [...]`) :**
   ```http
   POST https://lukeni.vercel.app/api/agent
   Authorization: Bearer <LUKENI_AGENT_API_KEY>
   Content-Type: application/json

   {
     "action": "<nom_de_l_action>",
     "actor": { ...optionnel... },
     "payload": { ...données... }
   }
   ```

### Mode B — Directement depuis Arena avec le connecteur `supabase` activé
Si l'agent tourne dans une sandbox Arena où les scripts bash n'ont pas accès aux domaines externes, il lui suffit d'utiliser le connecteur **`supabase`** (projet `lcemtmzdvcgxgpircumh`) déjà connecté, en suivant exactement les schémas décrits dans `app/api/agent/route.ts` et `lib/agent-control.ts` !

---

## 2. Gérer l'identité (`actor`) : Agir comme le propriétaire OU comme un/plusieurs joueurs IA

Dans tout appel `POST /api/agent`, l'objet optionnel `"actor"` permet de choisir **qui agit** :

- **Par défaut (`actor` omis)** : L'agent agit automatiquement avec le profil `superadmin` principal (**Buta**, `c80e698d-785b-41f1-95d8-b042b6884fed`), exactement comme si c'était vous.
- **Incarner un compte précis** :
  ```json
  "actor": { "impersonate_email": "butacode08@gmail.com" }
  ```
- **Créer / incarner un ou plusieurs joueurs IA autonomes** (pour jouer en solo, faire jouer 2 ou 3 IA ensemble dans la même enquête ou à l'Awalé, ou jouer avec un humain) :
  ```json
  "actor": {
    "agent_name": "Inspecteur Makosso (IA)",
    "agent_username": "makosso_ia"
  }
  ```
  *(Crée automatiquement un vrai compte `auth.users` + `profiles` valide pour toutes les clés étrangères Supabase !)*

---

## 3. Catalogue complet des actions disponibles

### A. Presse (`/presse`)
- `press.list` : `{ status?: "published" | "draft", limit?: 25 }`
- `press.create` :
  ```json
  {
    "action": "press.create",
    "payload": {
      "title_fr": "Pétrole au Congo : ce que change le nouveau terminal GNL de Pointe-Noire",
      "summary_fr": "Décryptage complet des retombées budgétaires et énergétiques...",
      "content_fr": "## 1. Le contexte...\n\nTexte en Markdown...",
      "category": "Economie",
      "author_name": "Rédaction Lukeni",
      "cover_url": "https://...",
      "location_country": "République du Congo",
      "location_city": "Pointe-Noire",
      "status": "published",
      "is_breaking": false,
      "sources": [
        { "title": "Ministère des Hydrocarbures", "url": "https://...", "date": "2026-11-29" }
      ]
    }
  }
  ```
  *(Le vrai `reading_time_minutes` est calculé automatiquement selon la longueur du texte.)*
- `press.update` : `{ id: "<uuid>", ...champs }`
- `press.delete` : `{ id: "<uuid>" }`
- `press.post_live_update` : `{ article_id: "<uuid>", content: "...", is_pinned?: false }`
- `press.comment` : `{ article_id: "<uuid>", content: "..." }`
- `press.create_poll` : `{ question_fr: "...", options: ["Oui", "Non"], article_id?: "<uuid>", placements?: ["article_end", "press_intro"] }`
- `press.create_quiz` : `{ title_fr: "...", article_id?: "<uuid>", questions: [{ question_fr: "...", explanation_fr: "...", options: [{ text_fr: "...", is_correct: true }] }] }`

---

### B. Encyclopédie & Constellation (`/encyclopedie` & `/`)
- `encyclopedia.create_article` : `{ title_fr, summary_fr, content_fr, category?, image_url?, sources?: [], wikipedia_url?, timeline?: [{ year, title_fr, description_fr }], status?: "published" }`
- `encyclopedia.update_article` : `{ id, ... }`
- `encyclopedia.create_event` : `{ title_fr, year: 1960, month?: 8, day?: 15, desc_fr, country: "République du Congo", country_code: "🇨🇬", featured_on_landing?: true }`
- `encyclopedia.link_article_event` : `{ article_id, event_id }`
- `encyclopedia.create_personality` : `{ name_fr, short_bio_fr, image_url?, add_to_constellation?: true }`

---

### C. Chiffres & Macroéconomie (`/chiffres`)
- `macro.create_chart` :
  ```json
  {
    "action": "macro.create_chart",
    "payload": {
      "title_fr": "Production pétrolière du Congo (2022-2026)",
      "chart_type": "bar",
      "unit_fr": "Milliers de barils/jour",
      "source_fr": "OPEP / Ministère des Hydrocarbures",
      "source_url": "https://...",
      "category": "Economie",
      "data_points": [
        { "label_fr": "2024", "value": 262 },
        { "label_fr": "2025", "value": 275 },
        { "label_fr": "2026", "value": 285 }
      ]
    }
  }
  ```

---

### D. Jeu Investigation — Créer un dossier, des chapitres, des scènes 360°, des preuves, PNJ & énigmes (`/investigations`)
1. **Tout créer d'un seul coup (`investigation.create_full_bundle`) :**
   Permet à un agent de générer en **1 seule requête** un dossier d'enquête complet avec preuves (`key: "ev1"`), personnages + sujets d'interrogatoire (`key: "npc1"`), chapitres, énigmes + indices (`key: "enigma1"`), et scènes panoramiques avec hotspots reliés automatiquement par leurs `evidence_key` / `character_key` / `enigma_key` !
2. **Ou brique par brique :**
   - `investigation.list` / `investigation.get_full_dossier` (`{ investigation_id }`)
   - `investigation.create_dossier` (`{ title_fr, description_fr, difficulty, starting_cauris, reward_cauris, cover_url, status, intro_config?, outro_config? }`)
   - `investigation.update_dossier` (`{ investigation_id, status: "published", ... }`)
   - `investigation.create_chapter` (`{ investigation_id, step_order, title_fr, narrative_fr }`)
   - `investigation.create_scene` (`{ chapter_id, scene_order, title_fr, panorama_url, mission_fr, mission_objectives_fr, historical_context_fr, hotspots: [...] }`)
   - `investigation.update_scene` / `investigation.add_hotspot` (`{ scene_id, hotspot: { type: "evidence" | "enigma" | "character" | "transition" | "info", x_percent: 45, y_percent: 60, label_fr: "...", icon: "🔍", ... } }`)
   - `investigation.create_evidence` (`{ investigation_id, name_fr, media_url, caption_fr, discovery_msg_fr }`)
   - `investigation.create_character` (`{ investigation_id, name_fr, role, avatar_url, ai_prompt, topics: [{ question_fr, answer_fr }] }`)
   - `investigation.create_enigma` (`{ chapter_id, scene_id?, question_fr, expected_answer_fr, choices_fr?, correct_choice_index?, clues?: [...] }`)
   - `investigation.create_dialogue_tree` (`{ investigation_id, name, nodes: [{ key: "start", speaker_type: "npc", text_fr: "...", choices: [{ text_fr: "...", next_key: "n2" }] }] }`)
   - `investigation.create_board_node` (`{ investigation_id, title, image_url, linked_to?: [] }`)

---

### E. Jeu Investigation — Jouer soi-même (Solo IA, Coop Multi-IA, ou Coop avec un Humain !)
- `investigation.play.start_or_resume` : Démarre ou reprend une session pour l'`actor`.
- `investigation.play.create_group` : Crée une escouade multijoueur et renvoie un code `LUKENI-XXXXXX` + le lien direct `https://lukeni.vercel.app/investigations/<id>?code=LUKENI-XXXXXX` à donner à un humain ou à d'autres agents IA !
- `investigation.play.join_group` : `{ invite_code: "LUKENI-XXXXXX" }` — L'agent rejoint la partie de l'humain (ou d'une autre IA) et annonce son arrivée dans le chat temps réel !
- `investigation.play.get_state` : Voit la scène actuelle, les hotspots, les énigmes, les coéquipiers et les derniers messages du chat d'équipe.
- `investigation.play.move_scene` / `investigation.play.inspect_hotspot` / `investigation.play.collect_evidence` / `investigation.play.solve_enigma` / `investigation.play.update_notebook`
- `investigation.play.send_chat` & `investigation.play.read_chat` : Discute en direct dans le salon d'enquête avec le joueur humain ou les autres IA !

---

### F. Awalé en ligne (`/jeux/awale`) & Clubs de lecture (`/bibliotheque`)
- **Awalé :** `awale.create_room` (renvoie le code à 6 caractères), `awale.join_room` (`{ code }`), `awale.get_state`, `awale.make_move` (`{ code, pit_index: 0..11 }` avec calcul officiel des semailles et captures !), `awale.send_chat`.
- **Clubs de lecture :** `circle.join`, `circle.send_message`, `circle.update_page`.

---

### G. Accès générique Admin sur les 85+ tables métier (`db.*`)
Pour toute fonctionnalité additionnelle (Musique, Bibliothèque, Live Spots, Annonces, Publicités, etc.) :
- `db.select` / `db.insert` / `db.update` / `db.delete` sur n'importe quelle table métier autorisée dans `ALLOWED_DB_TABLES`.

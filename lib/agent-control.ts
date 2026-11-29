// lib/agent-control.ts
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export function getAgentAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server');
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function verifyAgentAuth(authHeader: string | null, headerApiKey: string | null): boolean {
  const secret = process.env.LUKENI_AGENT_API_KEY;
  if (!secret || secret.length < 16) return false;

  let provided = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    provided = authHeader.slice(7).trim();
  } else if (headerApiKey) {
    provided = headerApiKey.trim();
  }
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || `item-${Date.now()}`;
}

export function computeReadingTimeMinutes(text: string | null | undefined): number {
  if (!text) return 1;
  const words = text
    .replace(/[#*_`>\[\]()!~=-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export const AWALE_TOTAL_PITS = 12;

export function simulateAwaleMove(board: number[], pitIndex: number, isPlayer1: boolean) {
  let newBoard = [...board];
  let seeds = newBoard[pitIndex];
  if (seeds <= 0) {
    throw new Error(`La case ${pitIndex} est vide (0 graine).`);
  }
  if (isPlayer1 && (pitIndex < 0 || pitIndex > 5)) {
    throw new Error('PLAYER_1 ne peut jouer que les cases 0 à 5.');
  }
  if (!isPlayer1 && (pitIndex < 6 || pitIndex > 11)) {
    throw new Error('PLAYER_2 ne peut jouer que les cases 6 à 11.');
  }

  newBoard[pitIndex] = 0;
  let curr = pitIndex;

  while (seeds > 0) {
    curr = (curr + 1) % AWALE_TOTAL_PITS;
    if (curr === pitIndex) continue;
    newBoard[curr]++;
    seeds--;
  }

  let capturedSeeds = 0;
  let checkIdx = curr;
  const isOpponentSide = (idx: number) => (isPlayer1 ? idx >= 6 && idx <= 11 : idx >= 0 && idx <= 5);

  if (isOpponentSide(checkIdx)) {
    const oppStart = isPlayer1 ? 6 : 0;
    const oppEnd = isPlayer1 ? 11 : 5;
    let totalOpponentSeeds = 0;
    for (let i = oppStart; i <= oppEnd; i++) totalOpponentSeeds += newBoard[i];

    const tempBoard = [...newBoard];
    let tempCaptured = 0;

    while (isOpponentSide(checkIdx) && (tempBoard[checkIdx] === 2 || tempBoard[checkIdx] === 3)) {
      tempCaptured += tempBoard[checkIdx];
      tempBoard[checkIdx] = 0;
      checkIdx--;
      if (checkIdx < 0 || checkIdx >= AWALE_TOTAL_PITS) break;
      if (isPlayer1 && checkIdx < 6) break;
      if (!isPlayer1 && checkIdx > 5) break;
    }

    if (tempCaptured < totalOpponentSeeds) {
      newBoard = tempBoard;
      capturedSeeds = tempCaptured;
    }
  }

  const topEmpty = newBoard.slice(0, 6).every((s) => s === 0);
  const bottomEmpty = newBoard.slice(6, 12).every((s) => s === 0);

  return {
    newBoard,
    capturedSeeds,
    lastIndex: curr,
    isEndGame: topEmpty || bottomEmpty,
  };
}

export function generateInviteCode(prefix = 'LUKENI'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${prefix}-${code}`;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// Résolution ou création automatique d'un compte/profil joueur IA ou incarnation d'un utilisateur existant (ex: Buta)
export async function resolveOrCreateActorUserId(
  supabaseAdmin: SupabaseClient,
  opts: {
    user_id?: string;
    impersonate_email?: string;
    agent_name?: string;
    agent_username?: string;
    agent_avatar_url?: string;
    role?: 'user' | 'admin';
  }
): Promise<{ user_id: string; full_name: string; email?: string; created?: boolean }> {
  // 1. ID explicite
  if (opts.user_id) {
    const { data: prof } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', opts.user_id)
      .maybeSingle();
    if (prof) return { user_id: prof.id, full_name: prof.full_name || 'Utilisateur', email: prof.email };
  }

  // 2. Incarnation par email (ex: agir exactement comme le propriétaire)
  if (opts.impersonate_email) {
    const { data: prof } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email')
      .ilike('email', opts.impersonate_email.trim())
      .maybeSingle();
    if (prof) return { user_id: prof.id, full_name: prof.full_name || prof.email, email: prof.email };
  }

  // 3. Créer ou retrouver un joueur IA dédié (pour jouer en solo ou à plusieurs IA ou avec un humain)
  if (opts.agent_name || opts.agent_username) {
    const cleanSlug = slugify(opts.agent_username || opts.agent_name || 'agent-ia').replace(/-/g, '_').slice(0, 28);
    const botEmail = `agent.${cleanSlug}@agents.lukeni.app`;
    const displayName = opts.agent_name || opts.agent_username || 'Agent Lukeni';

    const { data: existingProf } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email')
      .eq('email', botEmail)
      .maybeSingle();

    if (existingProf) {
      return { user_id: existingProf.id, full_name: existingProf.full_name || displayName, email: botEmail, created: false };
    }

    // Créer un vrai auth.users via Admin API pour respecter toutes les Foreign Keys vers auth.users / profiles
    const randomPassword = `LukeniAgent!${crypto.randomBytes(16).toString('hex')}`;
    const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: botEmail,
      password: randomPassword,
      email_confirm: true,
      user_metadata: {
        full_name: displayName,
        username: `ia_${cleanSlug}`,
        is_ai_agent: true,
      },
    });

    if (authErr && !createdAuth?.user) {
      // Peut exister dans auth.users sans email dans profiles
      const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const usersList: any[] = listData?.users || [];
      const found = usersList.find((u) => u.email?.toLowerCase() === botEmail.toLowerCase());
      if (!found) throw new Error(`Impossible de créer le profil IA (${botEmail}): ${authErr.message}`);

      await supabaseAdmin.from('profiles').upsert({
        id: found.id,
        full_name: displayName,
        username: `ia_${cleanSlug}`,
        email: botEmail,
        avatar_url: opts.agent_avatar_url || null,
        role: opts.role || 'user',
        is_admin: opts.role === 'admin',
      });
      return { user_id: found.id, full_name: displayName, email: botEmail, created: false };
    }

    const uid = createdAuth.user!.id;
    await supabaseAdmin.from('profiles').upsert({
      id: uid,
      full_name: displayName,
      username: `ia_${cleanSlug}`,
      email: botEmail,
      avatar_url: opts.agent_avatar_url || null,
      role: opts.role || 'user',
      is_admin: opts.role === 'admin',
    });

    return { user_id: uid, full_name: displayName, email: botEmail, created: true };
  }

  // 4. Par défaut : agir en tant que superadmin principal de Lukeni ("comme si c'était toi")
  const { data: owner } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email')
    .eq('role', 'superadmin')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (owner) {
    return { user_id: owner.id, full_name: owner.full_name || 'Propriétaire Lukeni', email: owner.email };
  }

  const { data: anyAdmin } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email')
    .eq('is_admin', true)
    .limit(1)
    .maybeSingle();

  if (anyAdmin) {
    return { user_id: anyAdmin.id, full_name: anyAdmin.full_name || 'Admin Lukeni', email: anyAdmin.email };
  }

  throw new Error('Aucun profil administrateur trouvé pour incarner votre identité.');
}

export async function resolveCategoryId(
  supabaseAdmin: SupabaseClient,
  categoryInput?: string | null,
  space?: 'presse' | 'encyclopedie' | 'macro'
): Promise<string | null> {
  if (!categoryInput) return null;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(categoryInput.trim())) return categoryInput.trim();

  const { data: cats } = await supabaseAdmin.from('categories').select('*').eq('is_active', true);
  if (!cats || cats.length === 0) return null;

  const needle = slugify(categoryInput);
  const matched = cats.find(
    (c) =>
      slugify(c.name_fr || '') === needle ||
      slugify(c.name_en || '') === needle ||
      slugify(c.slug || '') === needle ||
      slugify(c.name_fr || '').includes(needle)
  );
  if (matched) return matched.id;

  if (space === 'presse') return cats.find((c) => c.show_presse)?.id || cats[0].id;
  if (space === 'encyclopedie') return cats.find((c) => c.show_encyclopedie)?.id || cats[0].id;
  if (space === 'macro') return cats.find((c) => c.show_macro)?.id || cats[0].id;
  return cats[0].id;
}

// Whitelist sécurisée de toutes les tables métier Lukeni contrôlables en générique si besoin
export const ALLOWED_DB_TABLES = new Set([
  'about_page',
  'ads',
  'article_events',
  'article_timeline',
  'articles',
  'awale_game_settings',
  'awale_player_stats',
  'book_comments',
  'book_suggestions',
  'categories',
  'character_topics',
  'circle_bookmarks',
  'circle_events',
  'circle_highlights',
  'circle_members',
  'circle_message_reactions',
  'circle_message_replies',
  'circle_messages',
  'circle_pinned_messages',
  'circle_polls',
  'circle_quizzes',
  'circle_reading_stages',
  'circle_summaries',
  'cosmic_stars',
  'daily_challenge',
  'daily_featured',
  'events',
  'game_messages',
  'game_rooms',
  'global_announcements',
  'instruments',
  'investigation_board',
  'investigation_chapters',
  'investigation_characters',
  'investigation_clues',
  'investigation_deduction_boards',
  'investigation_dialogue_choices',
  'investigation_dialogue_nodes',
  'investigation_dialogue_speakers',
  'investigation_dialogues',
  'investigation_enigmas',
  'investigation_evidences',
  'investigation_groups',
  'investigation_instructions',
  'investigation_intro_config',
  'investigation_message_reactions',
  'investigation_messages',
  'investigation_mini_game_clues',
  'investigation_mini_game_sessions',
  'investigation_mini_games',
  'investigation_outro_config',
  'investigation_scenes',
  'investigation_sessions',
  'investigation_timelines',
  'investigation_word_search',
  'investigation_word_search_clues',
  'investigations',
  'library_books',
  'live_spots',
  'lunar_events',
  'macro_chart_annotations',
  'macro_chart_data',
  'macro_chart_series',
  'macro_charts',
  'macro_globe_data',
  'macro_globe_relations',
  'macro_indicators',
  'macro_insights',
  'music_artists',
  'music_countries',
  'music_eras',
  'music_genres',
  'music_tracks',
  'personalities',
  'press_announcements',
  'press_archives',
  'press_articles',
  'press_authors',
  'press_comments',
  'press_digest',
  'press_live_updates',
  'press_polls',
  'press_quiz_questions',
  'press_quizzes',
  'press_suggestions',
  'profiles',
  'reading_circles',
  'search_suggestions',
  'social_settings',
  'topic_suggestions',
  'user_notes',
]);

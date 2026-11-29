// app/api/agent/route.ts
import { NextRequest, NextResponse } from 'next/server';
import {
  ALLOWED_DB_TABLES,
  computeReadingTimeMinutes,
  generateInviteCode,
  generateRoomCode,
  getAgentAdminClient,
  resolveCategoryId,
  resolveOrCreateActorUserId,
  simulateAwaleMove,
  slugify,
  verifyAgentAuth,
} from '@/lib/agent-control';

function unauthorized() {
  return NextResponse.json(
    {
      error: 'Unauthorized',
      hint: 'Pass Authorization: Bearer <LUKENI_AGENT_API_KEY> or x-lukeni-agent-key: <LUKENI_AGENT_API_KEY>',
    },
    { status: 401 }
  );
}

// ─── GET : Auto-découverte des capacités & état global de Lukeni ─────────────
export async function GET(req: NextRequest) {
  const isAuthed = verifyAgentAuth(
    req.headers.get('authorization'),
    req.headers.get('x-lukeni-agent-key')
  );
  if (!isAuthed) return unauthorized();

  try {
    const supabase = getAgentAdminClient();
    const { searchParams } = new URL(req.url);
    const includeContext = searchParams.get('context') !== 'false';

    let contextData: any = undefined;
    if (includeContext) {
      const [cats, authors, invs, recentPress, recentEncyclo] = await Promise.all([
        supabase.from('categories').select('id, name_fr, name_en, slug, color, show_presse, show_encyclopedie, show_macro').eq('is_active', true),
        supabase.from('press_authors').select('id, name, role_fr, role_en').eq('is_active', true),
        supabase.from('investigations').select('id, title_fr, status, difficulty, starting_cauris, reward_cauris').order('created_at', { ascending: false }).limit(20),
        supabase.from('press_articles').select('id, title_fr, status, category_id, location_country, created_at').order('created_at', { ascending: false }).limit(10),
        supabase.from('articles').select('id, title_fr, slug, status, is_published, created_at').order('created_at', { ascending: false }).limit(10),
      ]);

      contextData = {
        categories: cats.data || [],
        press_authors: authors.data || [],
        investigations: invs.data || [],
        recent_press_articles: recentPress.data || [],
        recent_encyclopedia_articles: recentEncyclo.data || [],
      };
    }

    return NextResponse.json({
      ok: true,
      platform: 'Lukeni — Agent Control Plane',
      version: '1.0.0',
      description:
        'Point de contrôle universel permettant à un agent IA autorisé de piloter Lukeni (Presse, Encyclopédie, Chiffres/Macro, Création complète de dossiers & scènes Investigation, Gameplay solo/coop multi-IA ou avec humains, Awalé, Clubs de lecture).',
      actions: {
        identity: ['actor.ensure'],
        press: [
          'press.list',
          'press.create',
          'press.update',
          'press.delete',
          'press.post_live_update',
          'press.comment',
          'press.create_poll',
          'press.create_quiz',
        ],
        encyclopedia: [
          'encyclopedia.list',
          'encyclopedia.create_article',
          'encyclopedia.update_article',
          'encyclopedia.create_event',
          'encyclopedia.link_article_event',
          'encyclopedia.create_personality',
        ],
        macro: ['macro.create_chart'],
        investigation_builder: [
          'investigation.list',
          'investigation.get_full_dossier',
          'investigation.create_dossier',
          'investigation.update_dossier',
          'investigation.create_chapter',
          'investigation.create_scene',
          'investigation.update_scene',
          'investigation.add_hotspot',
          'investigation.create_evidence',
          'investigation.create_character',
          'investigation.create_character_topic',
          'investigation.create_enigma',
          'investigation.create_clue',
          'investigation.create_dialogue_tree',
          'investigation.create_board_node',
          'investigation.create_full_bundle',
        ],
        investigation_play: [
          'investigation.play.start_or_resume',
          'investigation.play.get_state',
          'investigation.play.create_group',
          'investigation.play.join_group',
          'investigation.play.move_scene',
          'investigation.play.inspect_hotspot',
          'investigation.play.collect_evidence',
          'investigation.play.solve_enigma',
          'investigation.play.send_chat',
          'investigation.play.read_chat',
          'investigation.play.update_notebook',
        ],
        awale_play: [
          'awale.create_room',
          'awale.join_room',
          'awale.get_state',
          'awale.make_move',
          'awale.send_chat',
        ],
        reading_circle: [
          'circle.join',
          'circle.send_message',
          'circle.update_page',
        ],
        generic_admin_db: [
          'db.select',
          'db.insert',
          'db.update',
          'db.delete',
        ],
      },
      context: contextData,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

// ─── POST : Exécution d'une commande ou d'un batch d'actions ─────────────────
export async function POST(req: NextRequest) {
  const isAuthed = verifyAgentAuth(
    req.headers.get('authorization'),
    req.headers.get('x-lukeni-agent-key')
  );
  if (!isAuthed) return unauthorized();

  try {
    const supabase = getAgentAdminClient();
    const body = await req.json();

    // Support batch : { actions: [ { action: '...', payload: {...}, actor: {...} }, ... ] }
    if (Array.isArray(body?.actions)) {
      const results = [];
      for (const item of body.actions) {
        const res = await executeSingleAction(supabase, item.action, item.payload || {}, item.actor || body.actor || {});
        results.push({ action: item.action, ...res });
      }
      return NextResponse.json({ ok: true, batch: true, results });
    }

    const { action, payload = {}, actor = {} } = body || {};
    if (!action || typeof action !== 'string') {
      return NextResponse.json(
        { ok: false, error: 'Missing "action" string in JSON body. Call GET /api/agent to list supported actions.' },
        { status: 400 }
      );
    }

    const result = await executeSingleAction(supabase, action, payload, actor);
    return NextResponse.json({ ok: true, action, ...result });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Internal error' }, { status: 500 });
  }
}

async function executeSingleAction(
  supabase: ReturnType<typeof getAgentAdminClient>,
  action: string,
  payload: Record<string, any>,
  actorOpts: Record<string, any>
): Promise<{ data?: any; actor?: any; meta?: any }> {
  switch (action) {
    // =========================================================================
    // 1. IDENTITÉ / PROFIL JOUEUR IA OU INCARNATION PROPRIÉTAIRE
    // =========================================================================
    case 'actor.ensure': {
      const actor = await resolveOrCreateActorUserId(supabase, { ...actorOpts, ...payload });
      return { actor };
    }

    // =========================================================================
    // 2. PRESSE (/presse)
    // =========================================================================
    case 'press.list': {
      let q = supabase
        .from('press_articles')
        .select('*, categories(id, name_fr, name_en, color), press_authors(id, name)')
        .order('created_at', { ascending: false })
        .limit(payload.limit || 25);
      if (payload.status) q = q.eq('status', payload.status);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'press.create': {
      if (!payload.title_fr) throw new Error('title_fr est requis pour press.create');
      const categoryId = await resolveCategoryId(
        supabase,
        payload.category_id || payload.category || 'Economie',
        'presse'
      );
      const readingTime =
        payload.reading_time_minutes ||
        computeReadingTimeMinutes(payload.content_fr || payload.summary_fr);
      const finalStatus = payload.status || 'published';

      const insertPayload: Record<string, any> = {
        article_type: payload.article_type || 'written',
        title_fr: payload.title_fr,
        title_en: payload.title_en || payload.title_fr,
        summary_fr: payload.summary_fr || null,
        summary_en: payload.summary_en || payload.summary_fr || null,
        content_fr: payload.content_fr || null,
        content_en: payload.content_en || payload.content_fr || null,
        cover_url: payload.cover_url || null,
        cover_type: payload.cover_type || 'image',
        cover_video_url: payload.cover_video_url || null,
        category_id: categoryId,
        author_id: payload.author_id || null,
        author_name: payload.author_name || 'Rédaction Lukeni',
        status: finalStatus,
        published_at:
          finalStatus === 'published'
            ? payload.published_at || new Date().toISOString()
            : null,
        scheduled_publish_at: payload.scheduled_publish_at || null,
        reading_time_minutes: readingTime,
        sources: Array.isArray(payload.sources) ? payload.sources : null,
        media_items: Array.isArray(payload.media_items) ? payload.media_items : null,
        geographic_scope: payload.geographic_scope || 'national',
        location_country: payload.location_country || null,
        location_city: payload.location_city || null,
        location_latitude: payload.location_latitude ?? null,
        location_longitude: payload.location_longitude ?? null,
        is_live: Boolean(payload.is_live),
        is_breaking: Boolean(payload.is_breaking),
        related_articles_ids: payload.related_articles_ids || null,
        related_charts_ids: payload.related_charts_ids || [],
        font_size: payload.font_size || 'normal',
        font_family: payload.font_family || 'Merriweather',
      };

      const { data, error } = await supabase
        .from('press_articles')
        .insert(insertPayload)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        data,
        meta: { url: `https://lukeni.vercel.app/presse?article=${data.id}` },
      };
    }

    case 'press.update': {
      if (!payload.id) throw new Error('id est requis pour press.update');
      const updates = { ...payload };
      delete updates.id;
      if (updates.category && !updates.category_id) {
        updates.category_id = await resolveCategoryId(supabase, updates.category, 'presse');
        delete updates.category;
      }
      if (updates.content_fr && !updates.reading_time_minutes) {
        updates.reading_time_minutes = computeReadingTimeMinutes(updates.content_fr);
      }
      const { data, error } = await supabase
        .from('press_articles')
        .update(updates)
        .eq('id', payload.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'press.delete': {
      if (!payload.id) throw new Error('id est requis pour press.delete');
      const { error } = await supabase.from('press_articles').delete().eq('id', payload.id);
      if (error) throw new Error(error.message);
      return { data: { deleted_id: payload.id } };
    }

    case 'press.post_live_update': {
      if (!payload.article_id || !payload.content) {
        throw new Error('article_id et content sont requis');
      }
      const { data, error } = await supabase
        .from('press_live_updates')
        .insert({
          article_id: payload.article_id,
          content: payload.content,
          author: payload.author || 'Direct Lukeni',
          media_url: payload.media_url || null,
          media_type: payload.media_type || null,
          is_pinned: Boolean(payload.is_pinned),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'press.comment': {
      if (!payload.article_id || !payload.content) {
        throw new Error('article_id et content sont requis');
      }
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data, error } = await supabase
        .from('press_comments')
        .insert({
          article_id: payload.article_id,
          user_id: actor.user_id,
          user_email: actor.email || 'agent@lukeni.app',
          user_name: payload.user_name || actor.full_name,
          content: payload.content,
          parent_comment_id: payload.parent_comment_id || null,
          is_blocked: false,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data, actor };
    }

    case 'press.create_poll': {
      if (!payload.question_fr || !Array.isArray(payload.options)) {
        throw new Error('question_fr et options[] sont requis');
      }
      const formattedOptions = payload.options.map((opt: any, idx: number) => ({
        id: opt.id || `opt_${idx + 1}`,
        text_fr: typeof opt === 'string' ? opt : opt.text_fr,
        text_en: typeof opt === 'string' ? opt : opt.text_en || opt.text_fr,
        votes: opt.votes || 0,
      }));
      const { data, error } = await supabase
        .from('press_polls')
        .insert({
          question_fr: payload.question_fr,
          question_en: payload.question_en || payload.question_fr,
          poll_type: payload.poll_type || 'classic',
          options: formattedOptions,
          article_id: payload.article_id || null,
          is_active: payload.is_active !== false,
          placements: payload.placements || ['article_end'],
          image_url: payload.image_url || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'press.create_quiz': {
      if (!payload.title_fr || !Array.isArray(payload.questions)) {
        throw new Error('title_fr et questions[] sont requis');
      }
      const { data: quiz, error: qErr } = await supabase
        .from('press_quizzes')
        .insert({
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          article_id: payload.article_id || null,
          placements: payload.placements || ['article_end'],
        })
        .select()
        .single();
      if (qErr) throw new Error(qErr.message);

      const qRows = payload.questions.map((q: any) => ({
        quiz_id: quiz.id,
        question_fr: q.question_fr,
        question_en: q.question_en || q.question_fr,
        type: q.type || 'multiple',
        image_url: q.image_url || null,
        explanation_fr: q.explanation_fr || null,
        explanation_en: q.explanation_en || q.explanation_fr || null,
        options: (q.options || []).map((o: any, i: number) => ({
          id: o.id || `qopt_${i + 1}`,
          text_fr: o.text_fr,
          text_en: o.text_en || o.text_fr,
          is_correct: Boolean(o.is_correct),
        })),
      }));

      const { data: questions, error: qsErr } = await supabase
        .from('press_quiz_questions')
        .insert(qRows)
        .select();
      if (qsErr) throw new Error(qsErr.message);

      return { data: { quiz, questions } };
    }

    // =========================================================================
    // 3. ENCYCLOPÉDIE (/encyclopedie)
    // =========================================================================
    case 'encyclopedia.list': {
      const { data, error } = await supabase
        .from('articles')
        .select('*, categories(id, name_fr, name_en)')
        .order('created_at', { ascending: false })
        .limit(payload.limit || 25);
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'encyclopedia.create_article': {
      if (!payload.title_fr) throw new Error('title_fr est requis pour encyclopedia.create_article');
      const categoryId = await resolveCategoryId(
        supabase,
        payload.category_id || payload.category,
        'encyclopedie'
      );
      const baseSlug = payload.slug || slugify(payload.title_fr);
      const { data: existingSlug } = await supabase
        .from('articles')
        .select('id')
        .eq('slug', baseSlug)
        .maybeSingle();
      const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;
      const status = payload.status || 'published';

      const { data, error } = await supabase
        .from('articles')
        .insert({
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          slug: finalSlug,
          summary_fr: payload.summary_fr || null,
          summary_en: payload.summary_en || payload.summary_fr || null,
          content_fr: payload.content_fr || null,
          content_en: payload.content_en || payload.content_fr || null,
          image_url: payload.image_url || null,
          category_id: categoryId,
          status,
          is_published: status === 'published',
          reading_time:
            payload.reading_time || computeReadingTimeMinutes(payload.content_fr),
          author_name: payload.author_name || 'Encyclopédie Lukeni',
          wikipedia_url: payload.wikipedia_url || null,
          sources: Array.isArray(payload.sources) ? payload.sources : [],
          source_links: Array.isArray(payload.source_links) ? payload.source_links : null,
          gallery_images: Array.isArray(payload.gallery_images) ? payload.gallery_images : [],
          timeline: Array.isArray(payload.timeline) ? payload.timeline : [],
          latitude: payload.latitude ?? null,
          longitude: payload.longitude ?? null,
          audio_url: payload.audio_url || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        data,
        meta: { url: `https://lukeni.vercel.app/encyclopedie/${data.slug}` },
      };
    }

    case 'encyclopedia.update_article': {
      if (!payload.id) throw new Error('id est requis');
      const updates = { ...payload };
      delete updates.id;
      if (updates.status) updates.is_published = updates.status === 'published';
      const { data, error } = await supabase
        .from('articles')
        .update(updates)
        .eq('id', payload.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'encyclopedia.create_event': {
      if (!payload.title_fr || payload.year === undefined) {
        throw new Error('title_fr et year sont requis pour encyclopedia.create_event');
      }
      const categoryId = await resolveCategoryId(
        supabase,
        payload.category_id || payload.category,
        'encyclopedie'
      );
      const slug = payload.slug || `${slugify(payload.title_fr)}-${payload.year}`;
      const month = payload.event_month ?? payload.month ?? null;
      const day = payload.event_day ?? payload.day ?? null;
      const descFr = payload.desc_fr || payload.description_fr || null;
      const descEn = payload.desc_en || payload.description_en || descFr;

      const { data, error } = await supabase
        .from('events')
        .insert({
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          desc_fr: descFr,
          desc_en: descEn,
          description_fr: descFr,
          description_en: descEn,
          year: Number(payload.year),
          month,
          day,
          event_month: month,
          event_day: day,
          country: payload.country || null,
          country_code: payload.country_code || '🌍',
          slug,
          image_url: payload.image_url || null,
          category_id: categoryId,
          importance: payload.importance ?? 3,
          latitude: payload.latitude ?? null,
          longitude: payload.longitude ?? null,
          status: payload.status || 'published',
          featured_on_landing: Boolean(payload.featured_on_landing),
          featured_on_explore: Boolean(payload.featured_on_explore),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'encyclopedia.link_article_event': {
      if (!payload.article_id || !payload.event_id) {
        throw new Error('article_id et event_id sont requis');
      }
      const { data, error } = await supabase
        .from('article_events')
        .insert({ article_id: payload.article_id, event_id: payload.event_id })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'encyclopedia.create_personality': {
      if (!payload.name_fr || !payload.short_bio_fr) {
        throw new Error('name_fr et short_bio_fr sont requis');
      }
      const slug = payload.slug || slugify(payload.name_fr);
      const { data: person, error } = await supabase
        .from('personalities')
        .insert({
          name_fr: payload.name_fr,
          name_en: payload.name_en || payload.name_fr,
          short_bio_fr: payload.short_bio_fr,
          short_bio_en: payload.short_bio_en || payload.short_bio_fr,
          image_url: payload.image_url || null,
          card_color: payload.card_color || '#D4AF37',
          slug,
          linked_article_id: payload.linked_article_id || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (payload.add_to_constellation) {
        await supabase.from('cosmic_stars').insert({
          personality_id: person.id,
          star_color: payload.star_color || '#D4AF37',
          is_active: true,
          is_shooting: Boolean(payload.is_shooting),
          position_x: payload.position_x ?? Math.floor(Math.random() * 80) + 10,
          position_y: payload.position_y ?? Math.floor(Math.random() * 80) + 10,
          star_size: payload.star_size ?? 3,
        });
      }
      return { data: person };
    }

    // =========================================================================
    // 4. CHIFFRES & MACRO (/chiffres & graphiques liés aux articles)
    // =========================================================================
    case 'macro.create_chart': {
      if (!payload.title_fr || !Array.isArray(payload.data_points)) {
        throw new Error('title_fr et data_points[] sont requis pour macro.create_chart');
      }
      const categoryId = await resolveCategoryId(
        supabase,
        payload.category_id || payload.category,
        'macro'
      );
      const workflowStatus = payload.workflow_status || 'published';
      const { data: chart, error: cErr } = await supabase
        .from('macro_charts')
        .insert({
          category_id: categoryId,
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          description_fr: payload.description_fr || null,
          description_en: payload.description_en || payload.description_fr || null,
          chart_type: payload.chart_type || 'bar',
          unit_fr: payload.unit_fr || '',
          unit_en: payload.unit_en || payload.unit_fr || '',
          source_fr: payload.source_fr || '',
          source_en: payload.source_en || payload.source_fr || '',
          source_url: payload.source_url || null,
          slug: payload.slug || slugify(payload.title_fr),
          data_status: payload.data_status || 'final',
          has_break_in_series: Boolean(payload.has_break_in_series),
          workflow_status: workflowStatus,
          is_active: true,
          published_at: workflowStatus === 'published' ? new Date().toISOString() : null,
        })
        .select()
        .single();
      if (cErr) throw new Error(cErr.message);

      let seriesMap: Record<string, string> = {};
      if (Array.isArray(payload.series) && payload.series.length > 0) {
        const sRows = payload.series.map((s: any, idx: number) => ({
          chart_id: chart.id,
          name_fr: s.name_fr,
          name_en: s.name_en || s.name_fr,
          color: s.color || '#0466c8',
          render_as: s.render_as || 'bar',
          axis: s.axis || 'left',
          sort_order: s.sort_order ?? idx,
        }));
        const { data: createdSeries, error: sErr } = await supabase
          .from('macro_chart_series')
          .insert(sRows)
          .select();
        if (sErr) throw new Error(sErr.message);
        (createdSeries || []).forEach((cs: any, idx: number) => {
          const key = payload.series[idx]?.key || cs.name_fr;
          seriesMap[key] = cs.id;
        });
      }

      const dRows = payload.data_points.map((dp: any, idx: number) => ({
        chart_id: chart.id,
        label_fr: String(dp.label_fr ?? dp.label ?? idx + 1),
        label_en: String(dp.label_en ?? dp.label_fr ?? dp.label ?? idx + 1),
        value: Number(dp.value),
        color: dp.color || '#0466c8',
        sort_order: dp.sort_order ?? idx,
        series_id: dp.series_id || (dp.series_key ? seriesMap[dp.series_key] : null) || null,
        period: dp.period || null,
        is_total: Boolean(dp.is_total),
        annotation_fr: dp.annotation_fr || null,
        annotation_en: dp.annotation_en || null,
      }));
      const { data: points, error: dpErr } = await supabase
        .from('macro_chart_data')
        .insert(dRows)
        .select();
      if (dpErr) throw new Error(dpErr.message);

      return { data: { chart, points } };
    }

    // =========================================================================
    // 5. INVESTIGATION — CRÉATION DE DOSSIERS, CHAPITRES, SCÈNES, ÉNIGMES, DIALOGUES
    // =========================================================================
    case 'investigation.list': {
      const { data, error } = await supabase
        .from('investigations')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.get_full_dossier': {
      if (!payload.investigation_id) throw new Error('investigation_id est requis');
      const invId = payload.investigation_id;

      const [inv, chapters, chars, dialogues, intro, outro, board] = await Promise.all([
        supabase.from('investigations').select('*').eq('id', invId).single(),
        supabase.from('investigation_chapters').select('*').eq('investigation_id', invId).order('step_order', { ascending: true }),
        supabase.from('investigation_characters').select('*').eq('investigation_id', invId),
        supabase.from('investigation_dialogues').select('*').eq('investigation_id', invId),
        supabase.from('investigation_intro_config').select('*').eq('investigation_id', invId).maybeSingle(),
        supabase.from('investigation_outro_config').select('*').eq('investigation_id', invId).maybeSingle(),
        supabase.from('investigation_board').select('*').eq('investigation_id', invId),
      ]);
      if (inv.error) throw new Error(inv.error.message);

      const chapIds = (chapters.data || []).map((c: any) => c.id);
      const [scenes, enigmas, evidences] = await Promise.all([
        chapIds.length
          ? supabase.from('investigation_scenes').select('*').in('chapter_id', chapIds).order('scene_order', { ascending: true })
          : Promise.resolve({ data: [] }),
        chapIds.length
          ? supabase.from('investigation_enigmas').select('*').in('chapter_id', chapIds)
          : Promise.resolve({ data: [] }),
        supabase.from('investigation_evidences').select('*').eq('entity_id', invId),
      ]);

      return {
        data: {
          dossier: inv.data,
          intro_config: intro.data,
          outro_config: outro.data,
          chapters: chapters.data || [],
          scenes: scenes.data || [],
          enigmas: enigmas.data || [],
          characters: chars.data || [],
          evidences: evidences.data || [],
          dialogues: dialogues.data || [],
          board_nodes: board.data || [],
        },
      };
    }

    case 'investigation.create_dossier': {
      if (!payload.title_fr) throw new Error('title_fr est requis pour investigation.create_dossier');
      const { data: dossier, error } = await supabase
        .from('investigations')
        .insert({
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          description_fr: payload.description_fr || payload.desc_fr || null,
          description_en: payload.description_en || payload.desc_en || payload.description_fr || null,
          cover_url: payload.cover_url || null,
          difficulty: payload.difficulty || 'intermediaire',
          reward_cauris: payload.reward_cauris ?? 50,
          starting_cauris: payload.starting_cauris ?? 50,
          status: payload.status || 'draft',
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (payload.intro_config) {
        await supabase.from('investigation_intro_config').insert({
          investigation_id: dossier.id,
          ...payload.intro_config,
        });
      }
      if (payload.outro_config) {
        await supabase.from('investigation_outro_config').insert({
          investigation_id: dossier.id,
          ...payload.outro_config,
        });
      }
      return {
        data: dossier,
        meta: { url: `https://lukeni.vercel.app/investigations/${dossier.id}` },
      };
    }

    case 'investigation.update_dossier': {
      if (!payload.investigation_id && !payload.id) {
        throw new Error('investigation_id (ou id) est requis');
      }
      const targetId = payload.investigation_id || payload.id;
      const updates = { ...payload };
      delete updates.id;
      delete updates.investigation_id;
      const { data, error } = await supabase
        .from('investigations')
        .update(updates)
        .eq('id', targetId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.create_chapter': {
      if (!payload.investigation_id || !payload.title_fr) {
        throw new Error('investigation_id et title_fr sont requis');
      }
      const { data, error } = await supabase
        .from('investigation_chapters')
        .insert({
          investigation_id: payload.investigation_id,
          step_order: payload.step_order ?? 1,
          title_fr: payload.title_fr,
          title_en: payload.title_en || payload.title_fr,
          narrative_fr: payload.narrative_fr || payload.title_fr,
          narrative_en: payload.narrative_en || payload.narrative_fr || payload.title_fr,
          panorama_url: payload.panorama_url || null,
          panorama_hotspots: payload.panorama_hotspots || [],
          panorama_thumbnail: payload.panorama_thumbnail || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.create_scene': {
      if (!payload.chapter_id || !payload.panorama_url) {
        throw new Error('chapter_id et panorama_url sont requis pour investigation.create_scene');
      }
      const { data, error } = await supabase
        .from('investigation_scenes')
        .insert({
          chapter_id: payload.chapter_id,
          scene_order: payload.scene_order ?? 1,
          title_fr: payload.title_fr || 'Nouvelle scène',
          title_en: payload.title_en || payload.title_fr || 'New scene',
          panorama_url: payload.panorama_url,
          thumbnail_url: payload.thumbnail_url || payload.panorama_url,
          hotspots: Array.isArray(payload.hotspots) ? payload.hotspots : [],
          ambient_audio_url: payload.ambient_audio_url || null,
          ambient_audio_volume: payload.ambient_audio_volume ?? 0.5,
          timer_duration: payload.timer_duration ?? null,
          visual_filter: payload.visual_filter || 'none',
          game_over_msg_fr: payload.game_over_msg_fr || null,
          game_over_msg_en: payload.game_over_msg_en || null,
          instruction_id: payload.instruction_id || null,
          mission_fr: payload.mission_fr || null,
          mission_en: payload.mission_en || payload.mission_fr || null,
          mission_objectives_fr: payload.mission_objectives_fr || [],
          mission_objectives_en: payload.mission_objectives_en || payload.mission_objectives_fr || [],
          mission_hint_fr: payload.mission_hint_fr || null,
          mission_hint_en: payload.mission_hint_en || null,
          historical_context_fr: payload.historical_context_fr || null,
          historical_context_en: payload.historical_context_en || null,
          intro_media_url: payload.intro_media_url || null,
          intro_media_type: payload.intro_media_type || null,
          intro_text_fr: payload.intro_text_fr || null,
          intro_text_en: payload.intro_text_en || null,
          intro_skip_allowed: payload.intro_skip_allowed ?? true,
          judgment_config: payload.judgment_config || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.update_scene': {
      if (!payload.scene_id && !payload.id) throw new Error('scene_id (ou id) est requis');
      const sceneId = payload.scene_id || payload.id;
      const updates = { ...payload };
      delete updates.id;
      delete updates.scene_id;
      const { data, error } = await supabase
        .from('investigation_scenes')
        .update(updates)
        .eq('id', sceneId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.add_hotspot': {
      if (!payload.scene_id || !payload.hotspot) {
        throw new Error('scene_id et hotspot sont requis');
      }
      const { data: scene, error: sErr } = await supabase
        .from('investigation_scenes')
        .select('hotspots')
        .eq('id', payload.scene_id)
        .single();
      if (sErr) throw new Error(sErr.message);

      const existingHotspots = Array.isArray(scene.hotspots) ? scene.hotspots : [];
      const h = payload.hotspot;
      const newHotspot = {
        id: h.id || crypto.randomUUID(),
        x_percent: h.x_percent ?? 50,
        y_percent: h.y_percent ?? 50,
        type: h.type || 'info',
        label_fr: h.label_fr || 'Indice',
        label_en: h.label_en || h.label_fr || 'Clue',
        icon: h.icon || '🔍',
        ...h,
      };
      const updated = [...existingHotspots, newHotspot];
      const { data, error } = await supabase
        .from('investigation_scenes')
        .update({ hotspots: updated })
        .eq('id', payload.scene_id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data: { scene: data, added_hotspot: newHotspot } };
    }

    case 'investigation.create_evidence': {
      if (!payload.investigation_id && !payload.entity_id) {
        throw new Error('investigation_id (ou entity_id) et media_url sont requis');
      }
      if (!payload.media_url) throw new Error('media_url est requis');
      const { data, error } = await supabase
        .from('investigation_evidences')
        .insert({
          entity_id: payload.entity_id || payload.investigation_id,
          entity_type: payload.entity_type || 'investigation',
          media_url: payload.media_url,
          media_type: payload.media_type || 'image',
          name_fr: payload.name_fr || 'Pièce à conviction',
          name_en: payload.name_en || payload.name_fr || 'Evidence',
          caption_fr: payload.caption_fr || null,
          caption_en: payload.caption_en || payload.caption_fr || null,
          discovery_msg_fr: payload.discovery_msg_fr || null,
          discovery_msg_en: payload.discovery_msg_en || null,
          hotspot_position: payload.hotspot_position || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.create_character': {
      if (!payload.investigation_id || !payload.name_fr) {
        throw new Error('investigation_id et name_fr sont requis');
      }
      const { data: char, error } = await supabase
        .from('investigation_characters')
        .insert({
          investigation_id: payload.investigation_id,
          name_fr: payload.name_fr,
          name_en: payload.name_en || payload.name_fr,
          role: payload.role || 'witness',
          role_en: payload.role_en || payload.role || 'witness',
          avatar_url: payload.avatar_url || null,
          ai_prompt: payload.ai_prompt || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (Array.isArray(payload.topics) && payload.topics.length > 0) {
        const tRows = payload.topics.map((t: any, idx: number) => ({
          character_id: char.id,
          question_fr: t.question_fr,
          question_en: t.question_en || t.question_fr,
          answer_fr: t.answer_fr,
          answer_en: t.answer_en || t.answer_fr,
          required_evidence_id: t.required_evidence_id || null,
          unlocks_evidence_id: t.unlocks_evidence_id || null,
          topic_order: t.topic_order ?? idx,
        }));
        await supabase.from('character_topics').insert(tRows);
      }
      return { data: char };
    }

    case 'investigation.create_character_topic': {
      if (!payload.character_id || !payload.question_fr || !payload.answer_fr) {
        throw new Error('character_id, question_fr et answer_fr sont requis');
      }
      const { data, error } = await supabase
        .from('character_topics')
        .insert({
          character_id: payload.character_id,
          question_fr: payload.question_fr,
          question_en: payload.question_en || payload.question_fr,
          answer_fr: payload.answer_fr,
          answer_en: payload.answer_en || payload.answer_fr,
          required_evidence_id: payload.required_evidence_id || null,
          unlocks_evidence_id: payload.unlocks_evidence_id || null,
          topic_order: payload.topic_order ?? 0,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.create_enigma': {
      if (!payload.chapter_id || !payload.question_fr) {
        throw new Error('chapter_id et question_fr sont requis');
      }
      const { data: enigma, error } = await supabase
        .from('investigation_enigmas')
        .insert({
          chapter_id: payload.chapter_id,
          scene_id: payload.scene_id || null,
          question_fr: payload.question_fr,
          question_en: payload.question_en || payload.question_fr,
          expected_answer_fr: payload.expected_answer_fr || null,
          expected_answer_en: payload.expected_answer_en || payload.expected_answer_fr || null,
          enigma_type: payload.enigma_type || 'text',
          response_type: payload.response_type || (payload.choices_fr ? 'qcm' : 'text'),
          choices_fr: payload.choices_fr || null,
          choices_en: payload.choices_en || payload.choices_fr || null,
          correct_choice_index: payload.correct_choice_index ?? null,
          evidence_id: payload.evidence_id || null,
          image_url: payload.image_url || null,
          audio_url: payload.audio_url || null,
          enigma_timer_seconds: payload.enigma_timer_seconds ?? null,
          timer_behavior: payload.timer_behavior || null,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);

      if (Array.isArray(payload.clues) && payload.clues.length > 0) {
        const cRows = payload.clues.map((c: any, idx: number) => ({
          enigma_id: enigma.id,
          text_fr: typeof c === 'string' ? c : c.text_fr,
          text_en: typeof c === 'string' ? c : c.text_en || c.text_fr,
          reveal_cost_cauris: c.reveal_cost_cauris ?? 10,
          clue_order: c.clue_order ?? idx + 1,
        }));
        await supabase.from('investigation_clues').insert(cRows);
      }
      return { data: enigma };
    }

    case 'investigation.create_clue': {
      if (!payload.enigma_id || !payload.text_fr) {
        throw new Error('enigma_id et text_fr sont requis');
      }
      const { data, error } = await supabase
        .from('investigation_clues')
        .insert({
          enigma_id: payload.enigma_id,
          text_fr: payload.text_fr,
          text_en: payload.text_en || payload.text_fr,
          reveal_cost_cauris: payload.reveal_cost_cauris ?? 10,
          clue_order: payload.clue_order ?? 1,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'investigation.create_dialogue_tree': {
      if (!payload.investigation_id || !payload.name || !Array.isArray(payload.nodes)) {
        throw new Error('investigation_id, name et nodes[] sont requis');
      }
      const { data: dialogue, error: dErr } = await supabase
        .from('investigation_dialogues')
        .insert({
          investigation_id: payload.investigation_id,
          name: payload.name,
        })
        .select()
        .single();
      if (dErr) throw new Error(dErr.message);

      // Map de clés symboliques (ex: "n1", "n2") -> UUID réel pour lier choix & auto_next
      const keyToUuid: Record<string, string> = {};
      payload.nodes.forEach((n: any, idx: number) => {
        const key = n.key || `node_${idx}`;
        keyToUuid[key] = crypto.randomUUID();
      });

      const nodeRows = payload.nodes.map((n: any, idx: number) => {
        const key = n.key || `node_${idx}`;
        return {
          id: keyToUuid[key],
          dialogue_id: dialogue.id,
          speaker_type: n.speaker_type || 'npc',
          speaker_npc_id: n.speaker_npc_id || null,
          text_fr: n.text_fr,
          text_en: n.text_en || n.text_fr,
          is_entry_point: n.is_entry_point ?? idx === 0,
          auto_next_node_id: n.auto_next_key ? keyToUuid[n.auto_next_key] || null : null,
          order_index: n.order_index ?? idx,
          audio_url_fr: n.audio_url_fr || null,
          audio_url_en: n.audio_url_en || null,
        };
      });

      const { error: nErr } = await supabase.from('investigation_dialogue_nodes').insert(nodeRows);
      if (nErr) throw new Error(nErr.message);

      const entryNode = nodeRows.find((r: any) => r.is_entry_point) || nodeRows[0];
      if (entryNode) {
        await supabase
          .from('investigation_dialogues')
          .update({ entry_node_id: entryNode.id })
          .eq('id', dialogue.id);
      }

      const choiceRows: any[] = [];
      payload.nodes.forEach((n: any, idx: number) => {
        const key = n.key || `node_${idx}`;
        const nodeId = keyToUuid[key];
        if (Array.isArray(n.choices)) {
          n.choices.forEach((ch: any, cIdx: number) => {
            choiceRows.push({
              node_id: nodeId,
              text_fr: ch.text_fr,
              text_en: ch.text_en || ch.text_fr,
              next_node_id: ch.next_key ? keyToUuid[ch.next_key] || null : ch.next_node_id || null,
              required_evidence_id: ch.required_evidence_id || null,
              unlocks_evidence_id: ch.unlocks_evidence_id || null,
              disappears_after_use: Boolean(ch.disappears_after_use),
              order_index: ch.order_index ?? cIdx,
            });
          });
        }
      });

      if (choiceRows.length > 0) {
        const { error: chErr } = await supabase
          .from('investigation_dialogue_choices')
          .insert(choiceRows);
        if (chErr) throw new Error(chErr.message);
      }

      return { data: { dialogue_id: dialogue.id, entry_node_id: entryNode?.id, nodes: keyToUuid } };
    }

    case 'investigation.create_board_node': {
      if (!payload.title || !payload.image_url) {
        throw new Error('title et image_url sont requis');
      }
      const { data, error } = await supabase
        .from('investigation_board')
        .insert({
          investigation_id: payload.investigation_id || null,
          title: payload.title,
          image_url: payload.image_url,
          pos_x: payload.pos_x ?? Math.floor(Math.random() * 400 + 50),
          pos_y: payload.pos_y ?? Math.floor(Math.random() * 300 + 50),
          rotation: payload.rotation ?? 0,
          filter_type: payload.filter_type || 'none',
          linked_to: payload.linked_to || [],
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data };
    }

    // Création d'une enquête jouable complète en 1 seul appel JSON !
    case 'investigation.create_full_bundle': {
      if (!payload.dossier?.title_fr) {
        throw new Error('dossier.title_fr est requis pour investigation.create_full_bundle');
      }
      const dossierRes = await executeSingleAction(
        supabase,
        'investigation.create_dossier',
        payload.dossier,
        actorOpts
      );
      const invId = dossierRes.data.id;

      const evidenceKeyMap: Record<string, string> = {};
      if (Array.isArray(payload.evidences)) {
        for (const ev of payload.evidences) {
          const evRes = await executeSingleAction(
            supabase,
            'investigation.create_evidence',
            { ...ev, investigation_id: invId },
            actorOpts
          );
          if (ev.key) evidenceKeyMap[ev.key] = evRes.data.id;
        }
      }

      const charKeyMap: Record<string, string> = {};
      if (Array.isArray(payload.characters)) {
        for (const ch of payload.characters) {
          const topics = (ch.topics || []).map((t: any) => ({
            ...t,
            required_evidence_id: t.required_evidence_key
              ? evidenceKeyMap[t.required_evidence_key]
              : t.required_evidence_id || null,
            unlocks_evidence_id: t.unlocks_evidence_key
              ? evidenceKeyMap[t.unlocks_evidence_key]
              : t.unlocks_evidence_id || null,
          }));
          const chRes = await executeSingleAction(
            supabase,
            'investigation.create_character',
            { ...ch, topics, investigation_id: invId },
            actorOpts
          );
          if (ch.key) charKeyMap[ch.key] = chRes.data.id;
        }
      }

      const createdChapters: any[] = [];
      if (Array.isArray(payload.chapters)) {
        for (let cIdx = 0; cIdx < payload.chapters.length; cIdx++) {
          const chapInput = payload.chapters[cIdx];
          const chapRes = await executeSingleAction(
            supabase,
            'investigation.create_chapter',
            {
              ...chapInput,
              investigation_id: invId,
              step_order: chapInput.step_order ?? cIdx + 1,
            },
            actorOpts
          );
          const chapId = chapRes.data.id;

          const enigmaKeyMap: Record<string, string> = {};
          if (Array.isArray(chapInput.enigmas)) {
            for (const en of chapInput.enigmas) {
              const enRes = await executeSingleAction(
                supabase,
                'investigation.create_enigma',
                {
                  ...en,
                  chapter_id: chapId,
                  evidence_id: en.evidence_key
                    ? evidenceKeyMap[en.evidence_key]
                    : en.evidence_id || null,
                },
                actorOpts
              );
              if (en.key) enigmaKeyMap[en.key] = enRes.data.id;
            }
          }

          const createdScenes: any[] = [];
          if (Array.isArray(chapInput.scenes)) {
            for (let sIdx = 0; sIdx < chapInput.scenes.length; sIdx++) {
              const scInput = chapInput.scenes[sIdx];
              const resolvedHotspots = (scInput.hotspots || []).map((h: any) => ({
                id: h.id || crypto.randomUUID(),
                x_percent: h.x_percent ?? 50,
                y_percent: h.y_percent ?? 50,
                type: h.type || 'info',
                label_fr: h.label_fr || 'Indice',
                label_en: h.label_en || h.label_fr || 'Clue',
                icon: h.icon || '🔍',
                ...h,
                evidence_id: h.evidence_key ? evidenceKeyMap[h.evidence_key] : h.evidence_id,
                character_id: h.character_key ? charKeyMap[h.character_key] : h.character_id,
                enigma_id: h.enigma_key ? enigmaKeyMap[h.enigma_key] : h.enigma_id,
              }));

              const scRes = await executeSingleAction(
                supabase,
                'investigation.create_scene',
                {
                  ...scInput,
                  chapter_id: chapId,
                  scene_order: scInput.scene_order ?? sIdx + 1,
                  hotspots: resolvedHotspots,
                },
                actorOpts
              );
              createdScenes.push(scRes.data);
            }
          }

          createdChapters.push({
            chapter: chapRes.data,
            scenes: createdScenes,
            enigmas: enigmaKeyMap,
          });
        }
      }

      return {
        data: {
          dossier: dossierRes.data,
          evidences: evidenceKeyMap,
          characters: charKeyMap,
          chapters: createdChapters,
        },
        meta: { url: `https://lukeni.vercel.app/investigations/${invId}` },
      };
    }

    // =========================================================================
    // 6. INVESTIGATION — GAMEPLAY IA (SOLO, MULTI-IA OU AVEC UN HUMAIN)
    // =========================================================================
    case 'investigation.play.start_or_resume': {
      if (!payload.investigation_id) throw new Error('investigation_id est requis');
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);

      const { data: existing } = await supabase
        .from('investigation_sessions')
        .select('*')
        .eq('investigation_id', payload.investigation_id)
        .eq('user_id', actor.user_id)
        .maybeSingle();

      if (existing && !payload.reset) {
        return { data: existing, actor };
      }

      const { data: inv } = await supabase
        .from('investigations')
        .select('starting_cauris')
        .eq('id', payload.investigation_id)
        .single();

      const { data: firstChap } = await supabase
        .from('investigation_chapters')
        .select('id')
        .eq('investigation_id', payload.investigation_id)
        .order('step_order', { ascending: true })
        .limit(1)
        .maybeSingle();

      let firstSceneId: string | null = null;
      if (firstChap?.id) {
        const { data: firstSc } = await supabase
          .from('investigation_scenes')
          .select('id')
          .eq('chapter_id', firstChap.id)
          .order('scene_order', { ascending: true })
          .limit(1)
          .maybeSingle();
        firstSceneId = firstSc?.id || null;
      }

      if (existing && payload.reset) {
        await supabase.from('investigation_sessions').delete().eq('id', existing.id);
      }

      const { data: session, error } = await supabase
        .from('investigation_sessions')
        .insert({
          investigation_id: payload.investigation_id,
          user_id: actor.user_id,
          character_id: payload.character_id || null,
          current_chapter_id: firstChap?.id || null,
          current_scene_id: firstSceneId,
          solved_enigmas: [],
          collected_evidences: [],
          visited_hotspot_ids: [],
          status: 'active',
          current_cauris: inv?.starting_cauris ?? 50,
          last_played_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { data: session, actor };
    }

    case 'investigation.play.get_state': {
      if (!payload.investigation_id && !payload.session_id) {
        throw new Error('investigation_id ou session_id est requis');
      }
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const q = supabase.from('investigation_sessions').select('*');
      const { data: session, error } = payload.session_id
        ? await q.eq('id', payload.session_id).single()
        : await q
            .eq('investigation_id', payload.investigation_id)
            .eq('user_id', actor.user_id)
            .maybeSingle();
      if (error) throw new Error(error.message);
      if (!session) return { data: null, actor };

      const [scene, enigmas, groupPeers, recentMessages] = await Promise.all([
        session.current_scene_id
          ? supabase.from('investigation_scenes').select('*').eq('id', session.current_scene_id).maybeSingle()
          : Promise.resolve({ data: null }),
        session.current_chapter_id
          ? supabase
              .from('investigation_enigmas')
              .select('id, question_fr, question_en, enigma_type, response_type, choices_fr, choices_en, scene_id')
              .eq('chapter_id', session.current_chapter_id)
          : Promise.resolve({ data: [] }),
        session.group_id
          ? supabase
              .from('investigation_sessions')
              .select('id, user_id, character_id, current_scene_id, collected_evidences, solved_enigmas')
              .eq('group_id', session.group_id)
          : Promise.resolve({ data: [] }),
        session.group_id
          ? supabase
              .from('investigation_messages')
              .select('*')
              .eq('group_id', session.group_id)
              .order('created_at', { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
      ]);

      return {
        actor,
        data: {
          session,
          current_scene: scene.data,
          available_enigmas: enigmas.data || [],
          group_peers: groupPeers.data || [],
          recent_group_messages: (recentMessages.data || []).reverse(),
        },
      };
    }

    case 'investigation.play.create_group': {
      if (!payload.investigation_id) throw new Error('investigation_id est requis');
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const session = started.data;
      const actor = started.actor;
      const inviteCode = payload.invite_code || generateInviteCode('LUKENI');

      const { data: group, error: gErr } = await supabase
        .from('investigation_groups')
        .insert({
          investigation_id: payload.investigation_id,
          created_by: actor.user_id,
          invite_code: inviteCode,
          max_players: payload.max_players ?? 6,
          status: 'playing',
        })
        .select()
        .single();
      if (gErr) throw new Error(gErr.message);

      await supabase
        .from('investigation_sessions')
        .update({
          group_id: group.id,
          group_code: inviteCode,
          is_group_creator: true,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', session.id);

      return {
        actor,
        data: {
          group,
          invite_code: inviteCode,
          join_url_for_human_or_ai: `https://lukeni.vercel.app/investigations/${payload.investigation_id}?code=${inviteCode}`,
        },
      };
    }

    case 'investigation.play.join_group': {
      if (!payload.invite_code && !payload.group_id) {
        throw new Error('invite_code ou group_id est requis');
      }
      const cleanCode = payload.invite_code ? String(payload.invite_code).toUpperCase().trim() : null;
      const { data: group, error: gErr } = cleanCode
        ? await supabase.from('investigation_groups').select('*').eq('invite_code', cleanCode).single()
        : await supabase.from('investigation_groups').select('*').eq('id', payload.group_id).single();
      if (gErr || !group) throw new Error('Groupe introuvable pour ce code');

      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: group.investigation_id, character_id: payload.character_id },
        actorOpts
      );

      const { data: updatedSession, error: uErr } = await supabase
        .from('investigation_sessions')
        .update({
          group_id: group.id,
          group_code: group.invite_code,
          is_group_creator: false,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', started.data.id)
        .select()
        .single();
      if (uErr) throw new Error(uErr.message);

      // Message système dans le salon temps réel pour prévenir les joueurs humains/IA
      await supabase.from('investigation_messages').insert({
        investigation_id: group.investigation_id,
        group_id: group.id,
        user_id: started.actor.user_id,
        content: `🕵️ ${started.actor.full_name} a rejoint l'équipe d'enquête !`,
        type: 'system',
      });

      return { actor: started.actor, data: { group, session: updatedSession } };
    }

    case 'investigation.play.move_scene': {
      if (!payload.investigation_id || !payload.scene_id) {
        throw new Error('investigation_id et scene_id sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const { data: targetScene } = await supabase
        .from('investigation_scenes')
        .select('id, chapter_id, title_fr')
        .eq('id', payload.scene_id)
        .single();
      if (!targetScene) throw new Error('Scène cible introuvable');

      const { data, error } = await supabase
        .from('investigation_sessions')
        .update({
          current_scene_id: targetScene.id,
          current_chapter_id: targetScene.chapter_id,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', started.data.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor: started.actor, data };
    }

    case 'investigation.play.inspect_hotspot': {
      if (!payload.investigation_id || !payload.hotspot_id) {
        throw new Error('investigation_id et hotspot_id sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const session = started.data;
      const sceneId = payload.scene_id || session.current_scene_id;
      const { data: scene } = await supabase
        .from('investigation_scenes')
        .select('*')
        .eq('id', sceneId)
        .single();
      if (!scene) throw new Error('Scène introuvable');

      const hotspot = (scene.hotspots || []).find((h: any) => h.id === payload.hotspot_id);
      if (!hotspot) throw new Error(`Hotspot ${payload.hotspot_id} introuvable dans cette scène`);

      const visited = Array.isArray(session.visited_hotspot_ids) ? session.visited_hotspot_ids : [];
      const newVisited = visited.includes(hotspot.id) ? visited : [...visited, hotspot.id];
      const collected = Array.isArray(session.collected_evidences) ? session.collected_evidences : [];
      const newCollected =
        hotspot.evidence_id && !collected.includes(hotspot.evidence_id)
          ? [...collected, hotspot.evidence_id]
          : collected;

      await supabase
        .from('investigation_sessions')
        .update({
          visited_hotspot_ids: newVisited,
          collected_evidences: newCollected,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', session.id);

      let evidenceData = null;
      if (hotspot.evidence_id) {
        const { data: ev } = await supabase
          .from('investigation_evidences')
          .select('*')
          .eq('id', hotspot.evidence_id)
          .maybeSingle();
        evidenceData = ev;
      }

      return {
        actor: started.actor,
        data: { hotspot, unlocked_evidence: evidenceData, total_collected: newCollected.length },
      };
    }

    case 'investigation.play.collect_evidence': {
      if (!payload.investigation_id || !payload.evidence_id) {
        throw new Error('investigation_id et evidence_id sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const session = started.data;
      const collected = Array.isArray(session.collected_evidences) ? session.collected_evidences : [];
      const newCollected = collected.includes(payload.evidence_id)
        ? collected
        : [...collected, payload.evidence_id];

      const { data, error } = await supabase
        .from('investigation_sessions')
        .update({
          collected_evidences: newCollected,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', session.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor: started.actor, data };
    }

    case 'investigation.play.solve_enigma': {
      if (!payload.investigation_id || !payload.enigma_id) {
        throw new Error('investigation_id et enigma_id sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const session = started.data;

      const { data: enigma, error: eErr } = await supabase
        .from('investigation_enigmas')
        .select('*')
        .eq('id', payload.enigma_id)
        .single();
      if (eErr || !enigma) throw new Error('Énigme introuvable');

      let isCorrect = false;
      if (enigma.correct_choice_index !== null && enigma.correct_choice_index !== undefined && payload.choice_index !== undefined) {
        isCorrect = Number(payload.choice_index) === Number(enigma.correct_choice_index);
      } else if (payload.answer !== undefined) {
        const normalize = (s: string) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
        const given = normalize(payload.answer);
        const expFr = normalize(enigma.expected_answer_fr || '');
        const expEn = normalize(enigma.expected_answer_en || '');
        isCorrect = Boolean((expFr && given === expFr) || (expEn && given === expEn));
      }

      const attempts = { ...(session.enigma_attempts || {}) };
      attempts[enigma.id] = (attempts[enigma.id] || 0) + 1;

      const solved = Array.isArray(session.solved_enigmas) ? session.solved_enigmas : [];
      const newSolved = isCorrect && !solved.includes(enigma.id) ? [...solved, enigma.id] : solved;

      const collected = Array.isArray(session.collected_evidences) ? session.collected_evidences : [];
      const newCollected =
        isCorrect && enigma.evidence_id && !collected.includes(enigma.evidence_id)
          ? [...collected, enigma.evidence_id]
          : collected;

      await supabase
        .from('investigation_sessions')
        .update({
          solved_enigmas: newSolved,
          collected_evidences: newCollected,
          enigma_attempts: attempts,
          last_played_at: new Date().toISOString(),
        })
        .eq('id', session.id);

      if (isCorrect && session.group_id) {
        await supabase.from('investigation_messages').insert({
          investigation_id: payload.investigation_id,
          group_id: session.group_id,
          user_id: started.actor.user_id,
          content: `🧩 ${started.actor.full_name} vient de résoudre une énigme clé !`,
          type: 'discovery',
          scene_id: session.current_scene_id,
        });
      }

      return {
        actor: started.actor,
        data: {
          correct: isCorrect,
          attempts_for_enigma: attempts[enigma.id],
          solved_enigmas: newSolved,
          unlocked_evidence_id: isCorrect ? enigma.evidence_id : null,
        },
      };
    }

    case 'investigation.play.send_chat': {
      if (!payload.investigation_id || !payload.content) {
        throw new Error('investigation_id et content sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const groupId = payload.group_id ?? started.data.group_id ?? null;

      const { data, error } = await supabase
        .from('investigation_messages')
        .insert({
          investigation_id: payload.investigation_id,
          group_id: groupId,
          user_id: started.actor.user_id,
          character_id: payload.character_id ?? started.data.character_id ?? null,
          content: payload.content,
          type: payload.type || 'text',
          scene_id: payload.scene_id ?? started.data.current_scene_id ?? null,
          replied_to_message_id: payload.replied_to_message_id || null,
          metadata: payload.metadata || { sent_by_ai_agent: true },
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor: started.actor, data };
    }

    case 'investigation.play.read_chat': {
      if (!payload.investigation_id) throw new Error('investigation_id est requis');
      let q = supabase
        .from('investigation_messages')
        .select('*')
        .eq('investigation_id', payload.investigation_id)
        .order('created_at', { ascending: false })
        .limit(payload.limit || 40);
      if (payload.group_id) q = q.eq('group_id', payload.group_id);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return { data: (data || []).reverse() };
    }

    case 'investigation.play.update_notebook': {
      if (!payload.investigation_id || payload.notebook === undefined) {
        throw new Error('investigation_id et notebook sont requis');
      }
      const started = await executeSingleAction(
        supabase,
        'investigation.play.start_or_resume',
        { investigation_id: payload.investigation_id },
        actorOpts
      );
      const { data, error } = await supabase
        .from('investigation_sessions')
        .update({ notebook: String(payload.notebook), last_played_at: new Date().toISOString() })
        .eq('id', started.data.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor: started.actor, data };
    }

    // =========================================================================
    // 7. AWALÉ EN LIGNE (/jeux/awale) — JOUER ENTRE IA OU AVEC UN HUMAIN
    // =========================================================================
    case 'awale.create_room': {
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const code = payload.code || generateRoomCode();
      const { data, error } = await supabase
        .from('game_rooms')
        .insert({
          code,
          status: 'WAITING',
          player1_id: actor.user_id,
          current_turn: 'PLAYER_1',
          board: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
          player1_score: 0,
          player2_score: 0,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return {
        actor,
        data,
        meta: {
          room_code: code,
          url: `https://lukeni.vercel.app/jeux/awale?room=${code}`,
        },
      };
    }

    case 'awale.join_room': {
      if (!payload.code && !payload.room_id) throw new Error('code ou room_id est requis');
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data: room, error: rErr } = payload.room_id
        ? await supabase.from('game_rooms').select('*').eq('id', payload.room_id).single()
        : await supabase.from('game_rooms').select('*').eq('code', String(payload.code).toUpperCase().trim()).single();
      if (rErr || !room) throw new Error('Partie Awalé introuvable');

      const { data, error } = await supabase
        .from('game_rooms')
        .update({
          player2_id: actor.user_id,
          status: 'PLAYING',
          last_move_at: new Date().toISOString(),
        })
        .eq('id', room.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data };
    }

    case 'awale.get_state': {
      if (!payload.code && !payload.room_id) throw new Error('code ou room_id est requis');
      const { data: room, error } = payload.room_id
        ? await supabase.from('game_rooms').select('*').eq('id', payload.room_id).single()
        : await supabase.from('game_rooms').select('*').eq('code', String(payload.code).toUpperCase().trim()).single();
      if (error) throw new Error(error.message);
      const { data: messages } = await supabase
        .from('game_messages')
        .select('*')
        .eq('game_id', room.id)
        .order('created_at', { ascending: false })
        .limit(20);
      return { data: { room, recent_messages: (messages || []).reverse() } };
    }

    case 'awale.make_move': {
      if ((!payload.room_id && !payload.code) || payload.pit_index === undefined) {
        throw new Error('room_id (ou code) et pit_index (0..11) sont requis');
      }
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data: room, error: rErr } = payload.room_id
        ? await supabase.from('game_rooms').select('*').eq('id', payload.room_id).single()
        : await supabase.from('game_rooms').select('*').eq('code', String(payload.code).toUpperCase().trim()).single();
      if (rErr || !room) throw new Error('Partie introuvable');
      if (room.status === 'FINISHED') throw new Error('Cette partie est déjà terminée');

      const isPlayer1 = room.player1_id === actor.user_id;
      const isPlayer2 = room.player2_id === actor.user_id;
      if (!isPlayer1 && !isPlayer2) {
        throw new Error('Cet acteur ne fait pas partie des joueurs de cette salle Awalé');
      }
      if ((room.current_turn === 'PLAYER_1' && !isPlayer1) || (room.current_turn === 'PLAYER_2' && !isPlayer2)) {
        throw new Error(`Ce n'est pas le tour de cet acteur (tour actuel: ${room.current_turn})`);
      }

      const move = simulateAwaleMove(room.board, Number(payload.pit_index), isPlayer1);
      let p1Score = room.player1_score + (isPlayer1 ? move.capturedSeeds : 0);
      let p2Score = room.player2_score + (!isPlayer1 ? move.capturedSeeds : 0);
      let status = room.status;
      let winner = room.winner;

      if (move.isEndGame || p1Score >= 25 || p2Score >= 25) {
        status = 'FINISHED';
        if (move.isEndGame) {
          p1Score += move.newBoard.slice(0, 6).reduce((a, b) => a + b, 0);
          p2Score += move.newBoard.slice(6, 12).reduce((a, b) => a + b, 0);
        }
        if (p1Score > p2Score) winner = room.player1_id;
        else if (p2Score > p1Score) winner = room.player2_id;
      }

      const { data: updated, error } = await supabase
        .from('game_rooms')
        .update({
          board: move.newBoard,
          player1_score: p1Score,
          player2_score: p2Score,
          current_turn: isPlayer1 ? 'PLAYER_2' : 'PLAYER_1',
          status,
          winner,
          last_move_at: new Date().toISOString(),
        })
        .eq('id', room.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data: { room: updated, captured_seeds: move.capturedSeeds } };
    }

    case 'awale.send_chat': {
      if (!payload.room_id || !payload.content) throw new Error('room_id et content sont requis');
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data, error } = await supabase
        .from('game_messages')
        .insert({
          game_id: payload.room_id,
          user_id: actor.user_id,
          content: payload.content,
          type: payload.type || 'text',
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data };
    }

    // =========================================================================
    // 8. CLUBS DE LECTURE (/bibliotheque)
    // =========================================================================
    case 'circle.join': {
      if (!payload.circle_id) throw new Error('circle_id est requis');
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data: existing } = await supabase
        .from('circle_members')
        .select('*')
        .eq('circle_id', payload.circle_id)
        .eq('user_id', actor.user_id)
        .maybeSingle();
      if (existing) return { actor, data: existing };

      const { data, error } = await supabase
        .from('circle_members')
        .insert({
          circle_id: payload.circle_id,
          user_id: actor.user_id,
          role: payload.role || 'member',
          current_page: 1,
          last_active_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data };
    }

    case 'circle.send_message': {
      if (!payload.circle_id || !payload.content) {
        throw new Error('circle_id et content sont requis');
      }
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data, error } = await supabase
        .from('circle_messages')
        .insert({
          circle_id: payload.circle_id,
          user_id: actor.user_id,
          content: payload.content,
          page_number: payload.page_number ?? null,
          replied_to_message_id: payload.replied_to_message_id || null,
          type: payload.type || 'text',
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data };
    }

    case 'circle.update_page': {
      if (!payload.circle_id || payload.current_page === undefined) {
        throw new Error('circle_id et current_page sont requis');
      }
      const actor = await resolveOrCreateActorUserId(supabase, actorOpts);
      const { data, error } = await supabase
        .from('circle_members')
        .update({
          current_page: Number(payload.current_page),
          last_active_at: new Date().toISOString(),
        })
        .eq('circle_id', payload.circle_id)
        .eq('user_id', actor.user_id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { actor, data };
    }

    // =========================================================================
    // 9. CONTRÔLE UNIVERSEL ADMIN SUR TOUTES LES TABLES MÉTIER LUKENI
    // =========================================================================
    case 'db.select': {
      const table = payload.table;
      if (!table || !ALLOWED_DB_TABLES.has(table)) {
        throw new Error(`Table "${table}" non autorisée ou absente de la whitelist Lukeni`);
      }
      let q: any = supabase.from(table).select(payload.columns || '*');
      if (payload.filters && typeof payload.filters === 'object') {
        for (const [k, v] of Object.entries(payload.filters)) {
          q = v === null ? q.is(k, null) : q.eq(k, v);
        }
      }
      if (payload.order_by) {
        q = q.order(payload.order_by, { ascending: Boolean(payload.ascending) });
      }
      q = q.limit(payload.limit || 50);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'db.insert': {
      const table = payload.table;
      if (!table || !ALLOWED_DB_TABLES.has(table)) {
        throw new Error(`Table "${table}" non autorisée`);
      }
      if (!payload.values) throw new Error('values est requis pour db.insert');
      const { data, error } = await supabase.from(table).insert(payload.values).select();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'db.update': {
      const table = payload.table;
      if (!table || !ALLOWED_DB_TABLES.has(table)) {
        throw new Error(`Table "${table}" non autorisée`);
      }
      if (!payload.values || !payload.match || typeof payload.match !== 'object') {
        throw new Error('values et match (ex: { id: "..." }) sont requis pour db.update');
      }
      let q: any = supabase.from(table).update(payload.values);
      for (const [k, v] of Object.entries(payload.match)) {
        q = q.eq(k, v);
      }
      const { data, error } = await q.select();
      if (error) throw new Error(error.message);
      return { data };
    }

    case 'db.delete': {
      const table = payload.table;
      if (!table || !ALLOWED_DB_TABLES.has(table)) {
        throw new Error(`Table "${table}" non autorisée`);
      }
      if (!payload.match || typeof payload.match !== 'object' || Object.keys(payload.match).length === 0) {
        throw new Error('match non vide (ex: { id: "..." }) est requis pour db.delete');
      }
      let q: any = supabase.from(table).delete();
      for (const [k, v] of Object.entries(payload.match)) {
        q = q.eq(k, v);
      }
      const { data, error } = await q.select();
      if (error) throw new Error(error.message);
      return { data };
    }

    default:
      throw new Error(
        `Action inconnue "${action}". Appelez GET /api/agent pour obtenir la liste complète des actions disponibles.`
      );
  }
}

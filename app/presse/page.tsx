// app/presse/page.tsx
import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import PressePage from './PresseClient';

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

function cleanSummary(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\[MEDIA:\d+\]/g, '')
    .replace(/[#*_`>\[\]()!~=-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const articleParam = resolved?.article;
  const rawParam = Array.isArray(articleParam) ? articleParam[0] : articleParam;
  const uuidMatch = rawParam?.match(
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  const articleId = uuidMatch ? uuidMatch[1] : rawParam;

  const baseMeta: Metadata = {
    title: 'Lukeni Presse — Actualités, Enquêtes & Décryptages',
    description:
      'Enquêtes économiques, géopolitiques et culturelles sur le Congo et le continent africain.',
    openGraph: {
      type: 'website',
      locale: 'fr_FR',
      siteName: 'Lukeni Presse',
      title: 'Lukeni Presse — Actualités, Enquêtes & Décryptages',
      description:
        'Enquêtes économiques, géopolitiques et culturelles sur le Congo et le continent africain.',
      url: 'https://lukeni.vercel.app/presse',
      images: [
        {
          url: 'https://lukeni.app/icon-512x512.png',
          width: 512,
          height: 512,
          alt: 'Lukeni Presse',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Lukeni Presse — Actualités, Enquêtes & Décryptages',
      description:
        'Enquêtes économiques, géopolitiques et culturelles sur le Congo et le continent africain.',
    },
  };

  if (!articleId) return baseMeta;

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) return baseMeta;

    const sb = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: article } = await sb
      .from('press_articles')
      .select(
        'id, title_fr, summary_fr, content_fr, cover_url, author_name, published_at, location_country, location_city'
      )
      .eq('id', articleId)
      .maybeSingle();

    if (!article) return baseMeta;

    const title = article.title_fr || 'Lukeni Presse';
    const description =
      cleanSummary(article.summary_fr) ||
      cleanSummary(article.content_fr) ||
      'Enquête et décryptage sur Lukeni Presse.';
    const cover = article.cover_url || 'https://lukeni.app/icon-512x512.png';
    const canonicalUrl = `https://lukeni.vercel.app/presse?article=${article.id}`;

    return {
      title,
      description,
      openGraph: {
        type: 'article',
        locale: 'fr_FR',
        siteName: 'Lukeni Presse',
        title,
        description,
        url: canonicalUrl,
        publishedTime: article.published_at || undefined,
        authors: article.author_name ? [article.author_name] : ['Lukeni Presse'],
        images: [
          {
            url: cover,
            width: 1200,
            height: 630,
            alt: title,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [cover],
      },
    };
  } catch {
    return baseMeta;
  }
}

export default function Page() {
  return <PressePage />;
}

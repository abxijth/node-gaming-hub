import { z } from 'zod';
import { ApiError, json, methodNotAllowed, readJsonBody, withHandler } from '../../_lib/http';
import { enforceRateLimit, getServiceClient } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const wikidata = 'https://www.wikidata.org/w/api.php';
const commons = 'https://commons.wikimedia.org/w/api.php';
const entityId = z.string().regex(/^Q[1-9][0-9]{0,14}$/);
const inputSchema = z.union([
  z.object({ query: z.string().trim().min(2).max(100) }),
  z.object({ entity_id: entityId }),
]);
const searchSchema = z.object({ search: z.array(z.object({
  id: entityId, label: z.string(), description: z.string().default(''),
})) });
const claimSchema = z.object({
  rank: z.string(),
  mainsnak: z.object({ datavalue: z.object({ value: z.unknown() }).optional() }),
});
const entitySchema = z.object({
  entities: z.record(z.object({ claims: z.record(z.array(claimSchema)).optional() })),
});
const artworkSchema = z.object({
  query: z.object({ pages: z.array(z.object({
    title: z.string(),
    imageinfo: z.array(z.object({
      descriptionurl: z.string(),
      thumburl: z.string().optional(),
      extmetadata: z.record(z.object({ value: z.string() })).optional(),
    })).optional(),
  })) }),
});

async function wikiRequest(endpoint: string, parameters: Record<string, string>) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ ...parameters, format: 'json', formatversion: '2', maxlag: '5' }).toString();
  const agent = 'NodeGamingHub/1.0 (https://nodegaminghub.com/contact; owner game catalogue)';
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': agent, 'api-user-agent': agent },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Wikimedia returned ${response.status}`);
  return response.json();
}

function attributionText(html: string) {
  return html.replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ')
    .replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim();
}

async function findArtwork(id: string) {
  const { entities } = entitySchema.parse(await wikiRequest(wikidata, { action: 'wbgetentities', ids: id, props: 'claims' }));
  const filename = entities[id]?.claims?.P18?.find((entry) =>
    entry.rank !== 'deprecated' && typeof entry.mainsnak.datavalue?.value === 'string')?.mainsnak.datavalue?.value;
  if (typeof filename !== 'string') return null;

  const { query } = artworkSchema.parse(await wikiRequest(commons, {
    action: 'query', titles: `File:${filename}`, prop: 'imageinfo', iiprop: 'url|extmetadata',
    iiurlwidth: '640', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Attribution|Restrictions',
  }));
  const page = query.pages[0];
  const image = page?.imageinfo?.[0];
  const metadata = image?.extmetadata;
  const license = metadata?.LicenseShortName?.value ?? '';
  const licenseUrl = metadata?.LicenseUrl?.value.replace(/^\/\//, 'https://') ?? '';
  const creator = attributionText(metadata?.Attribution?.value || metadata?.Artist?.value || '');
  const attributionRequired = /^CC BY(?:-SA)? [1-4]\.[05]$/.test(license);
  const unrestricted = /^(?:CC0(?: 1\.0)?|Public domain|PDM)$/i.test(license);
  if (!image?.thumburl || !/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(image.thumburl)
      || !image.descriptionurl.startsWith('https://commons.wikimedia.org/wiki/File:')
      || metadata?.Restrictions?.value?.trim() || (!attributionRequired && !unrestricted)
      || (attributionRequired && (!creator || !/^https:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\//.test(licenseUrl)))) {
    return null;
  }

  return {
    url: image.thumburl,
    attribution: {
      title: page.title.replace(/^File:/, ''),
      creator,
      license,
      license_url: /^https:\/\/creativecommons\.org\//.test(licenseUrl) ? licenseUrl : null,
      source_url: image.descriptionurl,
    },
  };
}

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const bearer = context.request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!bearer) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again.');
    const supabase = getServiceClient(context.env);
    const { data: { user }, error: userError } = await supabase.auth.getUser(bearer);
    if (userError || !user) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again.');
    const { data: actor, error } = await supabase.from('profiles')
      .select('role, is_active').eq('id', user.id).maybeSingle();
    if (error) throw error;
    if (actor?.role !== 'owner' || !actor.is_active) throw new ApiError(403, 'FORBIDDEN', 'Only the owner can look up games.');

    const parsed = inputSchema.safeParse(await readJsonBody(context.request));
    if (!parsed.success) throw new ApiError(400, 'INVALID_INPUT', 'Enter a game title to search.');
    await enforceRateLimit(supabase, context.request, `game-search:${user.id}`, 90, 60);

    try {
      if ('entity_id' in parsed.data) {
        return json({ artwork: await findArtwork(parsed.data.entity_id) });
      }
      const { search } = searchSchema.parse(await wikiRequest(wikidata, {
        action: 'wbsearchentities', search: parsed.data.query, language: 'en', uselang: 'en', limit: '20',
      }));
      const matches = search.filter(({ description }) =>
        /\b(?:video|computer|arcade|racing) game\b/i.test(description)
          && !/\b(?:game series|franchise|trailer|preview special|soundtrack|news article|cancelled|canceled)\b/i.test(description));
      return json({ games: matches.slice(0, 8).map(({ id, label, description }) => ({ id, name: label, description })) });
    } catch {
      throw new ApiError(502, 'GAME_SEARCH_UNAVAILABLE', 'Game search is unavailable right now. Try again or add it manually.');
    }
  })(context);
};

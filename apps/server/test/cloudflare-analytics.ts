/** What Cloudflare's analytics answer a query that orders a dataset by a field it doesn't ask for,
 *  or null for any other: they refuse all of it. */
export function refusalOf(request: string): Response | null {
  const { query } = JSON.parse(request) as { query: string };
  const ordered = query.matchAll(
    /orderBy: \[([a-z]+)_(?:ASC|DESC)\]\) \{[\s\S]*?dimensions \{([^}]*)\}/gi,
  );
  for (const [, field = "", dimensions = ""] of ordered) {
    if (dimensions.split(/\s+/).includes(field)) continue;
    const message = `cannot order by ${field}: it is neither aggregated, nor a dimension`;
    return Response.json({ data: null, errors: [{ message }] });
  }
  return null;
}

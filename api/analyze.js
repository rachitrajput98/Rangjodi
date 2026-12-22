// Vercel serverless function: POST /api/analyze
// Checks the customer's login, rate-limits, asks Claude to read the outfit photo, returns matching chudi sets.
const SHADES = [
  ['Lal','#c4121f'],['Maroon','#6e0f24'],['Wine','#5a1640'],['Rani','#c2186a'],['Gajari','#e8465a'],
  ['Gulabi','#ef8fb0'],['Peach','#f4b08f'],['Orange','#e8701a'],['Mustard','#cf9a12'],['Peela','#f2cf1d'],
  ['Pista','#b5cf86'],['Mehendi','#6f7a24'],['Hara','#14804a'],['Bottle green','#0b4a32'],['Firozi','#14a3ad'],
  ['Aasmani','#8cc3ea'],['Royal blue','#1d47b0'],['Navy','#152452'],['Baingani','#6a2c91'],['Lavender','#b49ad6'],
  ['Brown','#6b4226'],['Cream','#efe3c4'],['Safed','#f5f3ee'],['Kala','#17141a'],['Silver','#b9bcc2'],['Golden','#c99a2e']
];
const HEX = Object.fromEntries(SHADES);
const NAMES = SHADES.map(s => s[0]);
const LIMIT_PER_HOUR = 10;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const PROMPT = `You match glass bangles (chudi) to Indian outfits for an online shop.
Look at the photo. It should show a lehenga, saree, suit, gown, blouse, dupatta or a piece of cloth.
Our bangle shade catalogue (use these exact names only): ${NAMES.join(', ')}.
Judge colours from the garment itself, ignoring skin, background, furniture and lighting tint. Correct for warm or yellow indoor light when you can.
Reply with JSON only, no other text:
{"is_outfit": boolean,
 "outfit_colours": [{"shade": "<catalogue name>", "share": <integer percent of the garment>}],  // 1 to 3 dominant garment colours, largest first
 "metallic": "gold" | "silver" | "none",   // zari, embroidery or border metal tone
 "contrast_shade": "<catalogue name>",     // one shade that looks good beside the main colour as a contrast bangle
 "confidence": "high" | "medium" | "low",
 "notes": "<one short English sentence for the customer, e.g. what you saw and why this pairing works>"}`;

function buildSets(a) {
  const main = a.outfit_colours[0].shade;
  const second = a.outfit_colours[1] ? a.outfit_colours[1].shade : null;
  const accent = a.metallic === 'silver' ? 'Silver' : 'Golden';
  let contrast = NAMES.includes(a.contrast_shade) ? a.contrast_shade : null;
  if (!contrast || contrast === main) contrast = second || (main === 'Maroon' ? 'Mustard' : 'Maroon');
  const p = main, c = contrast, s = second || contrast;
  return [
    { type: 'basic_exact', name: 'Basic: Exact match', price: 699,
      pattern: [p,p,p,p,accent,p,p,p,p], blurb: 'Every bangle in the colour of your outfit, with one metallic kada.' },
    { type: 'basic_contrast', name: 'Basic: Contrast pair', price: 699,
      pattern: [p,p,c,c,accent,c,c,p,p], blurb: `${p} with ${c} accents for a stand-out look.` },
    { type: 'bridal_premium', name: 'Bridal Premium', price: 999,
      pattern: [accent,p,p,s,accent,s,p,p,accent], blurb: 'Fuller bridal stack with metallic kadas at both ends and the centre.' }
  ].map(x => ({ ...x, shades: [...new Set(x.pattern)] }));
}

function parseJson(text) {
  const i = text.indexOf('{'), j = text.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('No JSON in model reply');
  return JSON.parse(text.slice(i, j + 1));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE, ANTHROPIC_API_KEY } = process.env;
  if (!SUPABASE_URL || !SERVICE || !ANTHROPIC_API_KEY) return res.status(500).json({ error: 'Server is not configured yet.' });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Please sign in first.' });
  const ur = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } });
  if (!ur.ok) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  const user = await ur.json();

  const image = req.body && req.body.image;
  if (typeof image !== 'string' || image.length < 100 || image.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(image))
    return res.status(400).json({ error: 'Please upload a valid photo (JPG or PNG).' });

  const since = encodeURIComponent(new Date(Date.now() - 3600e3).toISOString());
  const cr = await fetch(`${SUPABASE_URL}/rest/v1/analysis_log?user_id=eq.${user.id}&created_at=gte.${since}&select=id`,
    { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Prefer: 'count=exact', Range: '0-0' } });
  const used = parseInt((cr.headers.get('content-range') || '').split('/')[1], 10) || 0;
  if (used >= LIMIT_PER_HOUR) return res.status(429).json({ error: 'You have reached the hourly photo limit. Please try again later.' });
  await fetch(`${SUPABASE_URL}/rest/v1/analysis_log`, { method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: user.id }) });

  let analysis;
  try {
    const ar = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
        { type: 'text', text: PROMPT + (req.body.item_type ? `\nThe customer says this is a: ${String(req.body.item_type).slice(0, 30)}.` : '') } ] }] }) });
    if (!ar.ok) throw new Error('Claude API ' + ar.status);
    const data = await ar.json();
    analysis = parseJson((data.content || []).map(b => b.text || '').join(''));
  } catch (e) {
    return res.status(502).json({ error: 'We could not read this photo. Please try a clearer photo in daylight.' });
  }

  if (!analysis.is_outfit) return res.status(422).json({ error: 'This does not look like an outfit or cloth. Please upload a clear photo of it.' });
  const cols = (Array.isArray(analysis.outfit_colours) ? analysis.outfit_colours : [])
    .filter(c => NAMES.includes(c.shade) && !['Golden'].includes(c.shade)).slice(0, 3)
    .map(c => ({ shade: c.shade, share: Math.max(0, Math.min(100, Number(c.share) || 0)) }));
  if (!cols.length) return res.status(422).json({ error: 'We could not find the main colour. Please try another photo.' });
  analysis.outfit_colours = cols;
  analysis.metallic = ['gold', 'silver', 'none'].includes(analysis.metallic) ? analysis.metallic : 'none';

  const sets = buildSets(analysis);
  const used_shades = new Set([...cols.map(c => c.shade), ...sets.flatMap(s => s.shades)]);
  return res.status(200).json({
    outfit_colours: cols, metallic: analysis.metallic,
    confidence: ['high', 'medium', 'low'].includes(analysis.confidence) ? analysis.confidence : 'medium',
    notes: String(analysis.notes || '').slice(0, 300), sets,
    shade_hex: Object.fromEntries([...used_shades].map(n => [n, HEX[n]]))
  });
};
module.exports._test = { buildSets, SHADES };

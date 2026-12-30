// Shared account helper. People sign in on the Injury page; every tool on this site can then
// use the same sign-in. The sign-in library only loads for people who are already signed in.
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.116.0/dist/umd/supabase.js';
const root = new URL('./', import.meta.url);
let client = null;

const script = (src) => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => no(new Error(`Couldn't load ${src}`));
  document.head.append(s);
});
export const hasSession = () => { try { return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)); } catch { return false; } };
export const signInUrl = new URL('app/', root).href;

// The connection itself, signed in or not. Only needed before sign-in, by the Add a league popup.
export async function connect() {
  if (!client) {
    if (!window.FIT_CONFIG) await script(new URL('app/config.js', root).href);
    if (!window.supabase?.createClient) await script(LIB);
    client = window.supabase.createClient(window.FIT_CONFIG.SUPABASE_URL, window.FIT_CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: false } });
  }
  return client;
}
// Resolves to { sb, user } or null when signed out.
export async function account() {
  if (!hasSession()) return null;
  await connect();
  const { data } = await client.auth.getSession();
  return data.session ? { sb: client, user: data.session.user } : null;
}

/* ---------- my players ---------- */

const TEAM_FIX = { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' }; // injury data -> schedule data
// [{ id, name, pos, team, teams: [{ name, slot, starter }] }] across every team on the account
export async function myPlayers(sb) {
  const [t, r] = await Promise.all([sb.from('user_teams').select('id,name'), sb.from('roster').select('team_id,player_id,lineup_slot')]);
  if (t.error || r.error) throw t.error ?? r.error;
  const teamName = new Map(t.data.map((x) => [x.id, x.name])), ids = [...new Set(r.data.map((x) => x.player_id))], people = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from('nfl_players').select('id,full_name,pos,team').in('id', ids.slice(i, i + 100));
    if (error) throw error;
    for (const p of data) people.set(p.id, { id: p.id, name: p.full_name, pos: p.pos === 'DEF' ? 'D/ST' : p.pos, team: TEAM_FIX[p.team] ?? p.team, teams: [] });
  }
  for (const x of r.data) people.get(x.player_id)?.teams.push({ name: teamName.get(x.team_id) ?? '', slot: x.lineup_slot, starter: !['BN', 'IR'].includes(x.lineup_slot) });
  return { teams: t.data.length, players: [...people.values()].filter((p) => p.team && p.teams.length) };
}

/* ---------- notifications on this device ---------- */

const b64 = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const worker = () => navigator.serviceWorker.getRegistration(new URL('app/', root).href);
// 'on' | 'off' | 'denied' | 'unsupported'
export async function pushState() {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await worker())?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
export async function enablePush(sb) {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = (await worker()) ?? (await navigator.serviceWorker.register(new URL('app/sw.js', root).href, { scope: new URL('app/', root).href }));
  for (let i = 0; !reg.active && i < 50; i++) await new Promise((ok) => setTimeout(ok, 200));
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(window.FIT_CONFIG.VAPID_PUBLIC_KEY) }));
  const j = sub.toJSON();
  const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
  if (error) throw error;
  return 'on';
}

/* ---------- linked leagues ---------- */

export const normName = (s) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.'’`]/g, '').replace(/-/g, ' ')
  .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// Defenses and running backs on every roster in each linked league:
// [{ teamId, team, league, syncedAt, players: [{ name, pos, team, mine }] }]
export async function linkedLeagues(sb) {
  const { data, error } = await sb.functions.invoke('api', { body: { action: 'takenPlayers' } });
  if (error || data?.error) throw error ?? new Error(data.error);
  return data.leagues.map((l) => ({ ...l, players: l.players.map((p) => ({ ...p, team: TEAM_FIX[p.team] ?? p.team })) }));
}
// Names for a league picker. Two teams in one league also show the team name.
export const leagueLabel = (l, all) => (all.filter((x) => x.league === l.league).length > 1 ? `${l.league}: ${l.team}` : l.league);

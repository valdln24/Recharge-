/* La voix de Pépite (17/12) : on parle, on touche « Envoyer », le texte part. Comme un assistant IA, pas la dictée du navigateur.
   L'appli enregistre la voix (MediaRecorder) et l'envoie ici ; Whisper (Workers AI, hébergé chez Cloudflare, sans conservation des données)
   la transforme en texte. Rien n'est gardé : ni l'audio, ni le texte. Seul un compteur par personne et par jour.
   Coût : 0,000513 $ la minute d'audio (prix public Cloudflare relevé le 17/12/2026), soit environ 0,05 $ pour 100 notes d'une minute. */
const MODEL = "@cf/openai/whisper-large-v3-turbo";
const MAX_BYTES = 6 * 1024 * 1024;   // ~3 min d'audio compressé
const PER_DAY = 80;                  // notes vocales par personne et par jour (filet contre les abus)

export class VoiceError extends Error { constructor(status, message) { super(message); this.status = status; } }

function toB64(buf) {
  const u = new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function transcribe(request, env, who) {
  if (!env.AI) throw new VoiceError(503, "La voix de Pépite n'est pas encore branchée.");
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  if (!/^(audio|video)\//.test(type)) throw new VoiceError(415, "Format audio non reconnu.");
  const len = +request.headers.get("Content-Length") || 0;
  if (len > MAX_BYTES) throw new VoiceError(413, "Message vocal trop long : 3 minutes au plus.");
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new VoiceError(413, "Message vocal trop long : 3 minutes au plus.");
  if (buf.byteLength < 800) return { text: "" };
  if (env.QUOTA && who) {
    const c = env.QUOTA.get(env.QUOTA.idFromName("voice:" + who.id)), day = new Date().toISOString().slice(0, 10);
    if ((await c.peek(day)) >= PER_DAY) throw new VoiceError(429, "Beaucoup de messages vocaux aujourd'hui : Pépite reprend demain. Vous pouvez écrire en attendant.");
    await c.add(day);
  }
  /* Les prénoms des clients et les produits aident Whisper à bien les écrire (envoyés par l'appli, jamais gardés) */
  let hint = "";
  try { hint = decodeURIComponent(request.headers.get("X-Hint") || ""); } catch { hint = ""; }
  hint = hint.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 600);
  const out = await env.AI.run(MODEL, {
    audio: toB64(buf), language: "fr", task: "transcribe", vad_filter: true, condition_on_previous_text: false,
    initial_prompt: "Vente à domicile : clientes, ventes, relances, prospects, rendez-vous." + (hint ? " " + hint : "")
  });
  const text = String((out && (out.text || (out.transcription_info && out.transcription_info.text))) || "").replace(/\s+/g, " ").trim();
  return { text: text.slice(0, 4000) };
}

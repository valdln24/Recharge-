// Recharge · la base des comptes, sans rien à créer à la main.
// Si une base D1 est branchée (liaison DB), elle est utilisée. Sinon, les mêmes tables vivent dans un
// petit stockage Cloudflare (Durable Object avec SQLite), créé automatiquement à la mise en ligne.
// Les deux s'utilisent de la même façon : prepare(sql).bind(...).first() / .run() / .all(), et batch([...]).
import { DurableObject } from "cloudflare:workers";
import m1 from "../migrations/0001_comptes.sql";
import m2 from "../migrations/0002_abonnement.sql";
import m3 from "../migrations/0003_mesure.sql";
import m4 from "../migrations/0004_parrainage.sql";
import m5 from "../migrations/0005_offres.sql";
import m6 from "../migrations/0006_playbook.sql";
import m7 from "../migrations/0007_rappel_essai.sql";
import m8 from "../migrations/0008_back_office.sql";
import m9 from "../migrations/0009_rappel_matin.sql";
import m10 from "../migrations/0010_coach_avis.sql";
import m11 from "../migrations/0011_reprise.sql";
import m12 from "../migrations/0012_fondateur_resiliation.sql";
import m13 from "../migrations/0013_equipe_partage.sql";
import m14 from "../migrations/0014_prix_equipe.sql";
import m15 from "../migrations/0015_codes_prives.sql";
import m16 from "../migrations/0016_groupes.sql";
import m17 from "../migrations/0017_codes_equipe.sql";
import m18 from "../migrations/0018_equipe_rattachee.sql";
import m19 from "../migrations/0019_equipe_vivante.sql";
import m20 from "../migrations/0020_challenges.sql";
import m21 from "../migrations/0021_equipe_minimum.sql";
import m22 from "../migrations/0022_code_une_fois.sql";
import m23 from "../migrations/0023_ambassadrice.sql";
import m24 from "../migrations/0024_places_en_attente.sql";
import m25 from "../migrations/0025_partenaire_manuel.sql";
import m26 from "../migrations/0026_paiement.sql";
import m27 from "../migrations/0027_tete_offerte.sql";
import m28 from "../migrations/0028_grille_1212.sql";
import m29 from "../migrations/0029_recommandation.sql";
import m30 from "../migrations/0030_affiliation.sql";
import m31 from "../migrations/0031_affil_target.sql";
import m32 from "../migrations/0032_from_pro.sql";
import m33 from "../migrations/0033_coach_usage.sql";
import m34 from "../migrations/0034_exit_offer.sql";
import m35 from "../migrations/0035_plume.sql";
import m36 from "../migrations/0036_prospection.sql";
import m37 from "../migrations/0037_packs_prospection.sql";
import m38 from "../migrations/0038_founder_grid.sql";

const MIGRATIONS = [m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12, m13, m14, m15, m16, m17, m18, m19, m20, m21, m22, m23, m24, m25, m26, m27, m28, m29, m30, m31, m32, m33, m34, m35, m36, m37, m38];
const statements = sql => sql.split("\n").map(l => l.replace(/--.*$/, "")).join("\n").split(";").map(x => x.trim()).filter(Boolean);

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      sql.exec("CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)");
      const done = new Set(sql.exec("SELECT n FROM _migrations").toArray().map(r => r.n));
      MIGRATIONS.forEach((m, i) => {
        if (done.has(i + 1)) return;
        ctx.storage.transactionSync(() => { for (const st of statements(m)) sql.exec(st); sql.exec("INSERT INTO _migrations (n) VALUES (?)", i + 1); });
      });
    });
  }
  run1(q, params, mode) {
    const cur = this.ctx.storage.sql.exec(q, ...params);
    if (mode === "run") { cur.toArray(); return { meta: { changes: cur.rowsWritten } }; }
    const rows = cur.toArray().map(r => ({ ...r }));
    return mode === "first" ? rows[0] || null : { results: rows };
  }
  async q(q, params, mode) { return this.run1(q, params, mode); }
  async batch(list) { return this.ctx.storage.transactionSync(() => list.map(([q, p]) => this.run1(q, p, "run"))); }
}

/* La même interface que D1, branchée sur le stockage ci-dessus */
export function storeDb(env) {
  const stub = env.STORE.get(env.STORE.idFromName("recharge"));
  const make = (sql, params = []) => ({
    _sql: sql, _p: params,
    bind: (...p) => make(sql, p),
    first: () => stub.q(sql, params, "first"),
    run: () => stub.q(sql, params, "run"),
    all: () => stub.q(sql, params, "all")
  });
  return { prepare: sql => make(sql), batch: list => stub.batch(list.map(s => [s._sql, s._p])) };
}

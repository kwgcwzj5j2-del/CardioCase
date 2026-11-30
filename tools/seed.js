// cases.json → supabase/seed_N.sql (dollar-quoted JSON, upsert)
const fs = require('fs');
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const per = 25; let part = 0;
for (let i = 0; i < cases.length; i += per) {
  part++;
  const rows = cases.slice(i, i + per).map((c) => {
    const j = JSON.stringify(c); if (j.includes('$cc$')) throw new Error('delimiter');
    const esc = (x) => (x || '').replace(/'/g, "''");
    return `('${c.id}', '${c.category}', '${esc(c.topic)}', '${esc(c.title)}', $cc$${j}$cc$::jsonb)`;
  });
  const sql = `-- CardioCase esetek ${i + 1}–${Math.min(i + per, cases.length)}\ninsert into public.cases (id, category, topic, title, data) values\n${rows.join(',\n')}\non conflict (id) do update set category = excluded.category, topic = excluded.topic, title = excluded.title, data = excluded.data, version = public.cases.version + 1, updated_at = now();\n`;
  fs.writeFileSync(`${process.argv[3]}/seed_${part}.sql`, sql);
}
console.log('parts', part);

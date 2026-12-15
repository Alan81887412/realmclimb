/* save_version.sql 與 sql/schema.sql 的本機驗證（PGlite，不連正式庫）：PGLITE=<@electric-sql/pglite 目錄> node map/dev/test/mp/sql_test.mjs */
const { PGlite } = await import((process.env.PGLITE || '/tmp/pgl/node_modules/@electric-sql/pglite') + '/dist/index.js');
import fs from 'node:fs';
const db = new PGlite();
const W = new URL('../../../../', import.meta.url).pathname;
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
insert into auth.users values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');`);
const schema = (await import('node:child_process')).execSync('git -C ' + W + ' show HEAD:sql/schema.sql').toString();
await db.exec(schema);
const sv = fs.readFileSync(W + 'map/dev/docs/save_version.sql', 'utf8');
await db.exec(sv); await db.exec(sv);
const as = async (uid, sql, params) => { await db.exec(`set role authenticated; select set_config('t.uid','${uid}',false);`); try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); } };
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
const save = (uid, patch, svv, base, dev) => as(uid, 'select public.player_save_v($1::jsonb,$2,$3,$4,$5) r', [JSON.stringify(patch), 'map1', svv, base, dev]).then(r => r[0].r);
const get = async uid => (await as(uid, 'select public.player_get() d'))[0].d;
const ok = (c, m) => { console.log(c ? '通過' : '失敗', m); if (!c) process.exitCode = 1; };
// 舊版角色已存在 → 地圖首次存檔不能清掉 lv
await as(U1, 'select public.player_set($1::jsonb)', [JSON.stringify({ name: '舊角', lv: 12, uid: 1 })]);
let r = await save(U1, { map1: { sv: 1, dev: 'A', cid: 'c1', t: 1, ls: {} }, map1pos: { X: 1, Y: 1, t: 10, cid: 'c1' } }, 1, 0, 'A');
let d = await get(U1); ok(r.ok && d.lv === 12 && d.name === '舊角' && d.map1.sv === 1 && d.map1pos.X === 1, '首次存檔保留舊版角色欄位：' + JSON.stringify(r));
// 沒有列 → 建空列再合併
r = await save(U2, { map1: { sv: 1, dev: 'B', cid: 'c9', t: 1, ls: {} } }, 1, 0, 'B'); d = await get(U2); ok(r.ok && d.map1.sv === 1, '沒有存檔列時自動建列');
// 別的裝置較新 → 拒絕
r = await save(U1, { map1: { sv: 2, dev: 'B', cid: 'c1', t: 2, ls: {} } }, 2, 0, 'B'); ok(r.ok === false && r.sv === 1, '另一裝置基準過期 → 拒絕');
// 同裝置過期 → stale，位置也不倒退
await save(U1, { map1: { sv: 5, dev: 'A', cid: 'c1', t: 5, ls: {} }, map1pos: { X: 5, Y: 5, t: 50, cid: 'c1' } }, 5, 1, 'A');
r = await save(U1, { map1: { sv: 4, dev: 'A', cid: 'c1', t: 4, ls: {} }, map1pos: { X: 4, Y: 4, t: 40, cid: 'c1' } }, 4, 1, 'A'); d = await get(U1);
ok(r.stale && d.map1.sv === 5 && d.map1pos.X === 5, '過期封包：進度與位置都不倒退 ' + JSON.stringify(r));
// 只有位置：較新收、較舊不收、別的角色不收
r = await save(U1, { map1pos: { X: 6, Y: 6, t: 60, cid: 'c1' } }, null, 5, 'A'); d = await get(U1); ok(r.ok && d.map1pos.X === 6, '只送較新位置 → 收');
r = await save(U1, { map1pos: { X: 3, Y: 3, t: 30, cid: 'c1' } }, null, 5, 'A'); d = await get(U1); ok(d.map1pos.X === 6, '只送較舊位置 → 不收');
r = await save(U1, { map1pos: { X: 7, Y: 7, t: 99, cid: 'cOld' } }, null, 5, 'A'); d = await get(U1); ok(d.map1pos.X === 6, '別的角色的位置 → 不收');
// player_set 保留 map1
await as(U1, 'select public.player_set($1::jsonb)', [JSON.stringify({ name: '匯入', lv: 3 })]); d = await get(U1); ok(d.name === '匯入' && d.map1 && d.map1.sv === 5 && d.map1pos, '舊版整列 set 保留 map1／map1pos');
// 讀取權限：只能讀自己
const rows = await as(U1, 'select user_id from public.players'); ok(rows.length === 1 && rows[0].user_id === U1, '只讀得到自己的列（' + rows.length + '）');
const pol = (await db.query("select policyname from pg_policies where tablename='players' order by 1")).rows.map(x => x.policyname); ok(pol.join() === 'players_insert_self,players_read_self,players_update_self', '政策：' + pol.join());
// anon 不能呼叫
await db.exec('set role anon'); try { await db.query("select public.player_save_v('{}'::jsonb,'map1',null,0,'x')"); ok(false, 'anon 不能呼叫'); } catch (e) { ok(/permission/.test(e.message), 'anon 不能呼叫 player_save_v'); } await db.exec('reset role');
// 復原段可以執行，而且讀取權限維持只讀自己
const tail = sv.slice(sv.indexOf('-- drop function if exists public.player_save_v')); const rb = tail.slice(0, tail.indexOf("notify pgrst") + 30).split('\n').map(l => l.replace(/^-- ?/, '')).join('\n');
await db.exec(rb);
const fn = (await db.query("select count(*)::int n from pg_proc where proname='player_save_v'")).rows[0].n;
const pol2 = (await db.query("select policyname from pg_policies where tablename='players' order by 1")).rows.map(x => x.policyname);
ok(fn === 0 && !pol2.includes('players_read'), '復原段：移除 player_save_v、讀取權限維持只讀自己');

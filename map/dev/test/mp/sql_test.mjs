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
let r = await save(U1, { map1: { sv: 1, dev: 'A', cid: 'c1', t: 1, ls: {} }, map1pos: { X: 1, Y: 1, t: 10, sv: 1, cid: 'c1' } }, 1, 0, 'A');
let d = await get(U1); ok(r.ok && d.lv === 12 && d.name === '舊角' && d.map1.sv === 1 && d.map1pos.X === 1, '首次存檔保留舊版角色欄位：' + JSON.stringify(r));
// 沒有列 → 建空列再合併
r = await save(U2, { map1: { sv: 1, dev: 'B', cid: 'c9', t: 1, ls: {} } }, 1, 0, 'B'); d = await get(U2); ok(r.ok && d.map1.sv === 1, '沒有存檔列時自動建列');
// 別的裝置較新 → 拒絕
r = await save(U1, { map1: { sv: 2, dev: 'B', cid: 'c1', t: 2, ls: {} } }, 2, 0, 'B'); ok(r.ok === false && r.sv === 1, '另一裝置基準過期 → 拒絕');
// 同裝置過期 → stale，位置也不倒退
await save(U1, { map1: { sv: 5, dev: 'A', cid: 'c1', t: 5, ls: {} }, map1pos: { X: 5, Y: 5, t: 50, sv: 5, cid: 'c1' } }, 5, 1, 'A');
r = await save(U1, { map1: { sv: 4, dev: 'A', cid: 'c1', t: 4, ls: {} }, map1pos: { X: 4, Y: 4, t: 40, sv: 4, cid: 'c1' } }, 4, 1, 'A'); d = await get(U1);
ok(r.stale && d.map1.sv === 5 && d.map1pos.X === 5, '過期封包：進度與位置都不倒退 ' + JSON.stringify(r));
// 只有位置：較新收、較舊不收、別的角色不收
r = await save(U1, { map1pos: { X: 6, Y: 6, t: 60, sv: 5, cid: 'c1' } }, null, 5, 'A'); d = await get(U1); ok(r.ok && d.map1pos.X === 6, '只送較新位置 → 收');
r = await save(U1, { map1pos: { X: 3, Y: 3, t: 30, sv: 5, cid: 'c1' } }, null, 5, 'A'); d = await get(U1); ok(d.map1pos.X === 6, '只送較舊位置 → 不收');
r = await save(U1, { map1pos: { X: 7, Y: 7, t: 99, sv: 5, cid: 'cOld' } }, null, 5, 'A'); d = await get(U1); ok(d.map1pos.X === 6, '別的角色的位置 → 不收');
// player_set 保留 map1
await as(U1, 'select public.player_set($1::jsonb)', [JSON.stringify({ name: '匯入', lv: 3 })]); d = await get(U1); ok(d.name === '匯入' && d.map1 && d.map1.sv === 5 && d.map1pos, '舊版整列 set 保留 map1／map1pos');
// 讀取權限：只能讀自己
const rows = await as(U1, 'select user_id from public.players'); ok(rows.length === 1 && rows[0].user_id === U1, '只讀得到自己的列（' + rows.length + '）');
const pol = (await db.query("select policyname from pg_policies where tablename='players' order by 1")).rows.map(x => x.policyname); ok(pol.join() === 'players_insert_self,players_read_self,players_update_self', '政策：' + pol.join());
// anon 不能呼叫
await db.exec('set role anon'); try { await db.query("select public.player_save_v('{}'::jsonb,'map1',null,0,'x')"); ok(false, 'anon 不能呼叫'); } catch (e) { ok(/permission/.test(e.message), 'anon 不能呼叫 player_save_v'); } await db.exec('reset role');

// ---- Astra T52 回歸案例 ----
{
  const U3 = '33333333-3333-3333-3333-333333333333'; await db.exec(`insert into auth.users values ('${U3}')`);
  await save(U3, { map1: { sv: 5, dev: 'A', cid: 'c1', t: 50, ls: {} }, map1pos: { X: 5, Y: 5, t: 100, sv: 5, cid: 'c1' } }, 5, 0, 'A');
  let r = await save(U3, { map1pos: { X: 4, Y: 4, t: 101, sv: 4, cid: 'c1' } }, null, 4, 'B'); let d = await get(U3);
  ok(d.map1pos.X === 5 && r.pos === false, '另一裝置基準過期（sv=4、t 較新）只送位置 → 不收（X=' + d.map1pos.X + '）');
  r = await save(U3, { map1: { sv: 4, dev: 'A', cid: 'c1', t: 40, ls: {} }, map1pos: { X: 3, Y: 3, t: 102, sv: 4, cid: 'c1' } }, 4, 4, 'A'); d = await get(U3);
  ok(r.stale && r.pos === false && d.map1pos.X === 5 && d.map1.sv === 5, '同裝置過期進度＋較新時間的位置 → 進度與位置都不收（X=' + d.map1pos.X + '）');
  r = await save(U3, { map1pos: { X: 7, Y: 7, t: 99, sv: 5, cid: 'c1' } }, null, 5, 'A'); d = await get(U3);
  ok(d.map1pos.X === 5, '同版本、移動時間較舊的位置 → 不收');
  r = await save(U3, { map1pos: { X: 8, Y: 8, t: 120, sv: 5, cid: 'c1' } }, null, 5, 'B'); d = await get(U3);
  ok(d.map1pos.X === 8, '另一裝置基準是最新（base=5）、同版本較新的移動 → 收');
}
// ---- 部署交界：舊版地圖只帶 map1 的 player_set、舊版遊戲整列 set，雙向順序 ----
{
  const U4 = '44444444-4444-4444-4444-444444444444', U5 = '55555555-5555-5555-5555-555555555555'; await db.exec(`insert into auth.users values ('${U4}'),('${U5}')`);
  // 舊版遊戲先建角色 → 舊版地圖接著 player_set 只含 map1
  await as(U4, 'select public.player_set($1::jsonb)', [JSON.stringify({ name: '舊角', lv: 30, uid: 4 })]);
  await as(U4, 'select public.player_set($1::jsonb)', [JSON.stringify({ map1: { v: 1, t: 1, ls: { rc_name: 'x' } } })]);
  let d = await get(U4); ok(d.name === '舊角' && d.lv === 30 && d.map1 && d.map1.v === 1, '舊版角色先建、地圖再 player_set（只含 map1）→ 舊版角色保留');
  // 地圖先建 → 舊版遊戲再整列 set
  await as(U5, 'select public.player_set($1::jsonb)', [JSON.stringify({ map1: { v: 2, sv: 3, dev: 'A', t: 1, ls: {} } })]);
  await as(U5, 'select public.player_set($1::jsonb)', [JSON.stringify({ name: '新註冊', lv: 1, uid: 5 })]);
  d = await get(U5); ok(d.name === '新註冊' && d.map1 && d.map1.sv === 3, '地圖先建、舊版再整列 set → map1 保留');
  // 舊版地圖（沒有版本號）不蓋掉已有版本號的 map1：player_set 與 player_update 都一樣
  await as(U5, 'select public.player_set($1::jsonb)', [JSON.stringify({ map1: { v: 1, t: 9, ls: { rc_old: '1' } } })]);
  d = await get(U5); ok(d.map1.sv === 3 && d.name === '新註冊', '舊版地圖 player_set 無版本 map1 → 不蓋掉有版本的 map1');
  await as(U5, 'select public.player_update($1::jsonb)', [JSON.stringify({ map1: { v: 1, t: 9, ls: {} }, lv: 2 })]);
  d = await get(U5); ok(d.map1.sv === 3 && d.lv === 2, '舊版地圖 player_update 無版本 map1 → map1 不動、其他欄位照常合併');
  await as(U5, 'select public.player_update($1::jsonb)', [JSON.stringify({ map1: { v: 2, sv: 4, dev: 'A', t: 10, ls: {} } })]);
  d = await get(U5); ok(d.map1.sv === 4, 'player_update 較新版本 map1 → 照常寫入');
}

// ---- Astra 複驗 f77a2c0：舊 RPC 旁路寫位置 ----
{
  const U6 = '66666666-6666-6666-6666-666666666666', U7 = '77777777-7777-7777-7777-777777777777'; await db.exec(`insert into auth.users values ('${U6}'),('${U7}')`);
  await save(U6, { map1: { v: 2, sv: 5, dev: 'A', cid: 'c', t: 50, ls: {} }, map1pos: { X: 5, Y: 5, t: 100, sv: 5, cid: 'c' } }, 5, 0, 'A');
  const old = JSON.stringify({ map1pos: { cid: 'c', sv: 4, t: 999, X: 4, Y: 9 } });
  await as(U6, 'select public.player_set($1::jsonb)', [old]); let d = await get(U6);
  ok(d.map1pos.X === 5 && d.map1pos.sv === 5, '舊 player_set 單送 sv=4 位置 → 不倒退（X=' + d.map1pos.X + '）');
  await as(U6, 'select public.player_update($1::jsonb)', [old]); d = await get(U6);
  ok(d.map1pos.X === 5 && d.map1pos.sv === 5, '舊 player_update 單送 sv=4 位置 → 不倒退（X=' + d.map1pos.X + '）');
  await as(U6, 'select public.player_update($1::jsonb)', [JSON.stringify({ map1pos: { X: 7, Y: 7, t: 5000 } })]); d = await get(U6);
  ok(d.map1pos.X === 5, '單送無版本、無角色的位置（player_update）→ 不收');
  await as(U6, 'select public.player_set($1::jsonb)', [JSON.stringify({ map1pos: { X: 7, Y: 7, t: 5000 } })]); d = await get(U6);
  ok(d.map1pos.X === 5, '單送無版本、無角色的位置（player_set）→ 不收');
  await as(U6, 'select public.player_update($1::jsonb)', [JSON.stringify({ map1pos: { X: 6, Y: 6, t: 200, sv: 5, cid: 'c' } })]); d = await get(U6);
  ok(d.map1pos.X === 6, '同版本、較新移動時間的位置（player_update）→ 收');
  // 原列有版本化進度但沒有位置：過期快照帶來的位置不留下
  await save(U7, { map1: { v: 2, sv: 5, dev: 'A', cid: 'c', t: 50, ls: {} } }, 5, 0, 'A');
  await as(U7, 'select public.player_set($1::jsonb)', [JSON.stringify({ map1: { v: 1, t: 9, ls: {} }, map1pos: { X: 8, Y: 8, t: 9999, sv: 9, cid: 'c' } })]); d = await get(U7);
  ok(d.map1.sv === 5 && !d.map1pos, '過期快照（player_set）＋位置、原列沒有位置 → 不留下傳入的位置');
  await as(U7, 'select public.player_update($1::jsonb)', [JSON.stringify({ map1: { v: 2, sv: 3, cid: 'c', t: 9, ls: {} }, map1pos: { X: 8, Y: 8, t: 9999, sv: 9, cid: 'c' } })]); d = await get(U7);
  ok(d.map1.sv === 5 && !d.map1pos, '過期快照（player_update）＋位置、原列沒有位置 → 不留下傳入的位置');
}
// 復原段可以執行，而且讀取權限維持只讀自己
const tail = sv.slice(sv.indexOf('-- drop function if exists public.player_save_v')); const rb = tail.slice(0, tail.indexOf("notify pgrst") + 30).split('\n').map(l => l.replace(/^-- ?/, '')).join('\n');
await db.exec(rb);
const fn = (await db.query("select count(*)::int n from pg_proc where proname='player_save_v'")).rows[0].n;
const pol2 = (await db.query("select policyname from pg_policies where tablename='players' order by 1")).rows.map(x => x.policyname);
ok(fn === 0 && !pol2.includes('players_read'), '復原段：移除 player_save_v、讀取權限維持只讀自己');
